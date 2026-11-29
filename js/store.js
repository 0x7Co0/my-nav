/**
 * 状态与同步
 *
 * 核心策略「离线优先」：
 *   1. 启动先渲染本地快照，0 延迟首屏
 *   2. 后台比对云端版本，有更新则无感替换
 *   3. 本地修改先落盘、再推云端（600ms 合并），失败可重试
 */
import { CACHE_KEY, CACHE_VERSION_KEY, RECENT_KEY } from './config.js'
import {
  DEFAULT_PROFILE,
  normalizeProfile,
  normalizeSite,
  uid,
  countSites,
  getDomain,
} from './data.js'
import * as cloud from './cloud.js'

const state = {
  profile: normalizeProfile(DEFAULT_PROFILE),
  cloudVersion: 0,
  dirty: false,
  user: null,
  authError: '',
  authBusy: false,
  cloudReady: false,
  syncState: 'local', // local | syncing | synced | pending | error
  syncError: '',
  editing: false,
  activeCategory: 'all',
  query: '',
  conflictNotice: false,
  // 公共推荐：所有人可见（含未登录），只有管理员能增删
  publicSites: [],
  publicLoaded: false,
  publicError: '',
  isAdmin: false,
}

const listeners = new Set()
export const getState = () => state

/** 云端是否已配置（供界面决定是否展示登录入口） */
export const isCloudReady = () => cloud.isConfigured()

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit() {
  for (const fn of listeners) fn(state)
}

/* ---------------- 本地持久化 ---------------- */

function readLocal() {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    const ver = Number(localStorage.getItem(CACHE_VERSION_KEY)) || 0
    return { profile: raw ? normalizeProfile(JSON.parse(raw)) : null, cloudVersion: ver }
  } catch {
    return { profile: null, cloudVersion: 0 }
  }
}

function persistLocal() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state.profile))
    localStorage.setItem(CACHE_VERSION_KEY, String(state.cloudVersion))
  } catch (err) {
    // 快照过大（图标 base64 太多）时降级：不阻断编辑，只提示
    state.syncError = '本机存储已满，快照未更新'
  }
}

/** 从旧版本迁移：早期「最近访问」单独存在 localStorage，现在并入 profile 一起同步 */
function migrateLegacyRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return
    const legacy = JSON.parse(raw)
    localStorage.removeItem(RECENT_KEY)
    if (!Array.isArray(legacy) || !legacy.length) return
    if ((state.profile.recent || []).length) return
    state.profile.recent = legacy.filter((id) => typeof id === 'string').slice(0, 12)
    // 走一遍规范化，顺手剔除已经不存在的站点 id
    state.profile = normalizeProfile(state.profile)
    persistLocal()
  } catch {
    /* 忽略 */
  }
}

/**
 * 记录一次访问。
 *
 * 特意不走 commit()：最近访问的变化不应该把本地标记成「有未推送修改」。
 * 否则下次登录时 syncDown 会优先上行本地数据，把另一台设备新增的站点冲掉。
 */
function rememberVisit(siteId) {
  const cur = state.profile.recent || []
  if (cur[0] === siteId) return
  state.profile.recent = [siteId, ...cur.filter((id) => id !== siteId)].slice(0, 12)
  persistLocal()
  if (state.user) scheduleSync()
  emit()
}

/** 合并本机与云端的记录：本机刚看过的优先，其余按云端顺序补充 */
function mergeRecent(local, remote) {
  const out = []
  for (const id of [...(local || []), ...(remote || [])]) {
    if (!out.includes(id)) out.push(id)
  }
  return out.slice(0, 12)
}

/* ---------------- 同步 ---------------- */

let syncTimer = 0

function scheduleSync() {
  clearTimeout(syncTimer)
  state.syncState = 'pending'
  emit()
  syncTimer = setTimeout(() => { void pushUp(false) }, 600)
}

async function pushUp(force) {
  if (!state.user) { state.syncState = 'local'; emit(); return }
  state.syncState = 'syncing'
  emit()

  const base = force ? null : state.cloudVersion
  let { data, error } = await cloud.saveRemote(state.profile, base)

  if (!error && data && data.conflict) {
    // 另一台设备先写入了：以本机为准覆盖，并记录提示
    const retry = await cloud.saveRemote(state.profile, null)
    data = retry.data
    error = retry.error
    if (!error) state.conflictNotice = true
  }

  if (error) {
    state.syncState = 'error'
    state.syncError = error
    emit()
    return
  }

  state.cloudVersion = Number(data && data.version) || state.cloudVersion
  state.dirty = false
  state.syncState = 'synced'
  state.syncError = ''
  persistLocal()
  emit()
}

async function syncDown(force) {
  state.syncState = 'syncing'
  emit()

  const { data, error } = await cloud.loadRemote()
  if (error) {
    state.syncState = 'error'
    state.syncError = error
    emit()
    return
  }

  // 云端还没有这份数据：把本机的推上去（首次登录即迁移）
  if (!data) { await pushUp(true); return }

  // 本机有未推送的修改，优先上行
  if (state.dirty && !force) { await pushUp(false); return }

  const remote = normalizeProfile(data.payload)
  // 最近访问取并集：本机记录在前、云端补充，任何一端都不会被直接抹掉
  remote.recent = mergeRecent(state.profile.recent, remote.recent)
  state.profile = remote
  state.cloudVersion = data.version
  state.dirty = false
  state.syncState = 'synced'
  state.syncError = ''
  persistLocal()
  emit()
}

/* ---------------- 启动 ---------------- */

export async function boot() {
  const local = readLocal()
  if (local.profile) state.profile = local.profile
  state.cloudVersion = local.cloudVersion
  migrateLegacyRecent()
  emit()

  // 没填 Supabase 配置：纯本地模式，不发任何网络请求
  state.cloudReady = cloud.isConfigured()
  if (!state.cloudReady) {
    state.syncState = 'local'
    emit()
    return state
  }

  const { session } = await cloud.readSession()
  if (session) {
    state.user = session.user || null
    state.syncState = 'syncing'
    emit()
    await syncDown(false)
  } else {
    state.syncState = 'local'
    emit()
  }

  // 公共推荐：所有人都要能看到，所以放在最后单独拉一次
  await refreshPublic(true)
  startPublicAutoRefresh()
  return state
}

/* ---------------- 认证 ---------------- */

export async function login(email, password) {
  state.authError = ''
  state.authBusy = true
  emit()

  const result = await cloud.signIn(email, password)
  state.authBusy = false

  if (result.error) {
    state.authError = result.error
    emit()
    return { error: result.error }
  }

  state.user = result.session ? result.session.user : null
  state.authError = ''
  emit()
  await syncDown(false)
  await refreshPublic(true)
  return {}
}

export async function register(email, password) {
  state.authError = ''
  state.authBusy = true
  emit()

  const result = await cloud.signUp(email, password)
  state.authBusy = false

  if (result.error) {
    state.authError = result.error
    emit()
    return { error: result.error }
  }

  // 项目开了「邮箱确认」时，注册成功但拿不到 session
  if (result.needsConfirm) {
    emit()
    return { needsConfirm: true }
  }

  state.user = result.session ? result.session.user : null
  state.authError = ''
  emit()
  await syncDown(false)
  await refreshPublic(true)
  return {}
}

export async function logout() {
  const { error } = await cloud.signOut()
  if (error) { state.authError = error; emit(); return }
  state.user = null
  state.isAdmin = false
  state.syncState = 'local'
  state.conflictNotice = false
  emit()
}

export async function refreshSync() {
  if (!state.user) return
  await syncDown(true)
}

/* ---------------- 公共推荐 ---------------- */

/** 网址归一化，仅用于比较「是否已公开」，不影响实际链接 */
function urlKey(url) {
  return String(url || '').trim().replace(/\/+$/, '').toLowerCase()
}

export function isPublished(url) {
  const key = urlKey(url)
  return state.publicSites.some((site) => urlKey(site.url) === key)
}

let publicAutoStarted = false
let publicRefreshTimer = 0
let lastPublicFetch = 0

/**
 * 拉取公开站点。
 * withRole 为 true 时顺带确认一次管理员身份（登录/启动时用），
 * 避免每次发布都多打一个请求。
 */
export async function refreshPublic(withRole = false) {
  lastPublicFetch = Date.now()
  const { sites, error } = await cloud.loadPublicSites()
  state.publicSites = sites
  state.publicError = error || ''
  state.publicLoaded = true
  if (withRole) state.isAdmin = state.user ? await cloud.checkAdmin() : false
  emit()
  return { error: state.publicError }
}

/**
 * 公开站点的自动刷新，两条通道：
 *   1. Realtime 推送 —— 另一台设备或另一个标签页发布后，这里立刻更新
 *   2. 切回标签页时补拉 —— Realtime 未开启时的兜底，30 秒内不重复请求
 * 只监听公开数据，不会动你自己的收藏，避免误覆盖本地未同步的修改。
 */
export function startPublicAutoRefresh() {
  if (publicAutoStarted || typeof document === 'undefined') return
  publicAutoStarted = true

  // 一次批量操作可能推来多个事件，合并成一次请求
  cloud.subscribePublicSites(() => {
    clearTimeout(publicRefreshTimer)
    publicRefreshTimer = setTimeout(() => { void refreshPublic(false) }, 300)
  })

  const onVisible = () => {
    if (document.visibilityState === 'hidden') return
    if (Date.now() - lastPublicFetch < 30000) return
    void refreshPublic(false)
  }

  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onVisible)
}

/** 把某个站点设为公开 / 取消公开。权限由数据库校验，这里只做前置提示。 */
export async function togglePublish(siteId) {
  if (!state.isAdmin) return { error: '当前账号没有发布权限' }

  let site = null
  let categoryName = ''
  for (const cat of state.profile.categories) {
    const hit = cat.sites.find((item) => item.id === siteId)
    if (hit) { site = hit; categoryName = cat.name; break }
  }
  if (!site) return { error: '找不到这个站点' }

  const already = isPublished(site.url)
  const result = already
    ? await cloud.unpublishSite(site.url)
    : await cloud.publishSite(site, categoryName)

  if (result.error) return { error: result.error }

  await refreshPublic(false)
  return { published: !already }
}

/** 按网址取消公开：公开区里的卡片不属于个人收藏时用它 */
export async function unpublishByUrl(url) {
  if (!state.isAdmin) return { error: '当前账号没有发布权限' }
  const result = await cloud.unpublishSite(url)
  if (result.error) return { error: result.error }
  await refreshPublic(false)
  return { published: false }
}

/* ---------------- 视图状态 ---------------- */

export function setQuery(q) { state.query = q; emit() }
export function setEditing(v) { state.editing = v; emit() }
export function setActiveCategory(id) { state.activeCategory = id; emit() }
export function clearConflictNotice() { state.conflictNotice = false; emit() }
export function recordVisit(siteId) { rememberVisit(siteId) }

/* ---------------- 数据修改 ---------------- */

function commit() {
  state.dirty = true
  persistLocal()
  if (state.user) scheduleSync()
  else state.syncState = 'local'
  emit()
}

function findCategory(id) {
  return state.profile.categories.find((c) => c.id === id) || null
}

export function addSite(categoryId, input) {
  const category = findCategory(categoryId)
  if (!category) return { error: '分类不存在' }
  const site = normalizeSite({ ...input, id: uid() })
  if (!site) return { error: '网址格式不正确' }
  category.sites.unshift(site)
  commit()
  return { site }
}

export function updateSite(siteId, patch) {
  for (const category of state.profile.categories) {
    const idx = category.sites.findIndex((s) => s.id === siteId)
    if (idx === -1) continue
    const before = category.sites[idx]
    const merged = normalizeSite({ ...before, ...patch, id: siteId })
    if (!merged) return { error: '网址格式不正确' }
    category.sites[idx] = merged
    commit()

    // 管理员改的站点若已公开，同步刷新公开副本，否则公共区会一直显示旧名字/旧地址
    if (state.isAdmin && isPublished(before.url)) {
      const renamed = urlKey(before.url) !== urlKey(merged.url)
      const syncPublicCopy = async () => {
        if (renamed) await cloud.unpublishSite(before.url)
        await cloud.publishSite(merged, category.name)
        await refreshPublic(false)
      }
      void syncPublicCopy().catch(() => {})
    }

    return { site: merged }
  }
  return { error: '站点不存在' }
}

export function deleteSite(siteId) {
  let removed = false
  for (const category of state.profile.categories) {
    const before = category.sites.length
    category.sites = category.sites.filter((s) => s.id !== siteId)
    if (category.sites.length !== before) removed = true
  }
  if (!removed) return { error: '站点不存在' }
  state.profile.hot = state.profile.hot.filter((id) => id !== siteId)
  commit()
  return {}
}

export function toggleHot(siteId) {
  const exists = state.profile.hot.includes(siteId)
  if (exists) {
    state.profile.hot = state.profile.hot.filter((id) => id !== siteId)
  } else {
    state.profile.hot = [...state.profile.hot, siteId].slice(-24)
  }
  commit()
  return { hot: !exists }
}

/** 把 fromId 移到 toId 之前（常去区排序） */
export function reorderHot(fromId, toId) {
  const hot = [...state.profile.hot]
  const from = hot.indexOf(fromId)
  const to = hot.indexOf(toId)
  if (from === -1 || to === -1 || from === to) return
  hot.splice(from, 1)
  hot.splice(to, 0, fromId)
  state.profile.hot = hot
  commit()
}

/** 调整分类顺序：把 fromId 移到 toId 的前面或后面 */
export function reorderCategory(fromId, toId, after = false) {
  if (fromId === toId) return {}
  const cats = state.profile.categories
  const from = cats.findIndex((c) => c.id === fromId)
  if (from === -1) return { error: '分类不存在' }

  const [moved] = cats.splice(from, 1)
  // 移除后索引会变化，必须重新定位
  let to = cats.findIndex((c) => c.id === toId)
  if (to === -1) {
    cats.splice(from, 0, moved)
    return { error: '目标分类不存在' }
  }
  if (after) to += 1

  cats.splice(to, 0, moved)
  commit()
  return {}
}

/** 跨分类移动站点 */
export function moveSite(siteId, targetCategoryId, beforeSiteId) {
  let moved = null
  for (const category of state.profile.categories) {
    const idx = category.sites.findIndex((s) => s.id === siteId)
    if (idx === -1) continue
    moved = category.sites.splice(idx, 1)[0]
    break
  }
  if (!moved) return { error: '站点不存在' }
  const target = findCategory(targetCategoryId)
  if (!target) return { error: '目标分类不存在' }
  const at = beforeSiteId ? target.sites.findIndex((s) => s.id === beforeSiteId) : -1
  if (at === -1) target.sites.push(moved)
  else target.sites.splice(at, 0, moved)
  commit()
  return {}
}

export function addCategory(name) {
  const clean = String(name || '').trim()
  if (!clean) return { error: '分类名不能为空' }
  if (state.profile.categories.some((c) => c.name === clean)) return { error: '分类已存在' }
  const category = { id: uid('c'), name: clean, sites: [] }
  state.profile.categories.push(category)
  commit()
  return { category }
}

export function renameCategory(id, name) {
  const category = findCategory(id)
  const clean = String(name || '').trim()
  if (!category) return { error: '分类不存在' }
  if (!clean) return { error: '分类名不能为空' }
  category.name = clean
  commit()
  return {}
}

export function deleteCategory(id) {
  const category = findCategory(id)
  if (!category) return { error: '分类不存在' }
  const ids = new Set(category.sites.map((s) => s.id))
  state.profile.hot = state.profile.hot.filter((hotId) => !ids.has(hotId))
  state.profile.categories = state.profile.categories.filter((c) => c.id !== id)
  if (state.activeCategory === id) state.activeCategory = 'all'
  commit()
  return {}
}

/**
 * 批量导入。items: [{ name, url, desc, icon, categoryName }]
 * 已存在的相同网址会被跳过，避免重复导入。
 */
export function importSites(items) {
  const existing = new Set(
    state.profile.categories.flatMap((c) => c.sites.map((s) => s.url.replace(/\/$/, ''))),
  )
  let added = 0
  let skipped = 0

  for (const item of items) {
    const site = normalizeSite(item)
    if (!site) { skipped += 1; continue }
    const key = site.url.replace(/\/$/, '')
    if (existing.has(key)) { skipped += 1; continue }

    const catName = String(item.categoryName || '').trim() || '未分类'
    let category = state.profile.categories.find((c) => c.name === catName)
    if (!category) {
      category = { id: uid('c'), name: catName, sites: [] }
      state.profile.categories.push(category)
    }
    category.sites.push(site)
    existing.add(key)
    added += 1
  }

  if (added > 0) commit()
  return { added, skipped }
}

export function resetToDefault() {
  state.profile = normalizeProfile(DEFAULT_PROFILE)
  state.profile.categories = state.profile.categories.map((c) => ({
    ...c,
    sites: c.sites.map((s) => ({ ...s, id: uid() })),
  }))
  state.profile.hot = []
  state.dirty = true
  persistLocal()
  if (state.user) scheduleSync()
  emit()
}

export function exportJson() {
  return JSON.stringify(state.profile, null, 2)
}

/** 供 UI 快速拿统计 */
export function stats() {
  return {
    total: countSites(state.profile),
    categories: state.profile.categories.length,
    hot: state.profile.hot.length,
  }
}

export { getDomain }
