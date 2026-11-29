/**
 * 数据访问层 · Supabase 适配器
 *
 * 设计意图：把「后端是谁」这件事全部关在这个文件里。
 * 上层（store.js / ui.js / editor.js）只认这里导出的函数，
 * 将来换后端只需要替换本文件实现，业务代码一行不用动。
 *
 * 依赖：index.html 通过 CDN 引入的 supabase-js（全局 window.supabase）
 */

import { SUPABASE_URL, SUPABASE_ANON_KEY, isCloudConfigured } from './config.js'

let client = null
let initError = ''

/** 配置是否完整。没配时整个应用降级为纯本地模式。 */
export function isConfigured() {
  return isCloudConfigured
}

function getClient() {
  if (client) return client
  if (!isCloudConfigured) {
    initError = '尚未填写 Supabase 地址与密钥，当前为纯本地模式'
    return null
  }
  // 防呆：secret key 会绕过 RLS，Supabase SDK 禁止在浏览器使用，
  // 这里提前拦下来给出中文提示，避免只看到一句英文报错
  if (SUPABASE_ANON_KEY.startsWith('sb_secret_')) {
    initError = '配置错了：config.js 里填的是 secret key（sb_secret_ 开头）。'
      + '请换成 publishable key —— Supabase 控制台 → Project Settings → API Keys → Publishable key'
    return null
  }
  const lib = window.supabase
  if (!lib || typeof lib.createClient !== 'function') {
    initError = 'Supabase 组件未加载，请检查网络后刷新'
    return null
  }
  try {
    client = lib.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  } catch (err) {
    initError = (err && err.message) || 'Supabase 初始化失败'
    return null
  }
  return client
}

/* ---------------- 错误信息中文化 ---------------- */

const ERROR_RULES = [
  [/invalid login credentials/i, '邮箱或密码不正确'],
  [/email not confirmed/i, '邮箱还没验证。请点邮件里的确认链接，或在 Supabase 后台关闭邮箱确认'],
  [/user already registered/i, '这个邮箱已经注册过了，请直接登录'],
  [/password should be at least (\d+)/i, '密码太短，至少需要 $1 位'],
  [/unable to validate email|invalid email/i, '邮箱格式不正确'],
  [/rate limit|too many requests|email rate limit exceeded/i, '请求太频繁了，稍等一会儿再试'],
  [/failed to fetch|networkerror|network error/i, '网络连接失败，请检查网络后重试'],
  [/relation .* does not exist/i, '数据表还没创建，请先在 Supabase 执行建表 SQL'],
  [/permission denied|row-level security/i, '没有权限执行这个操作，请重新登录'],
  [/jwt expired|invalid jwt/i, '登录状态已过期，请重新登录'],
  [/supabaseurl is required/i, '请先在 config.js 里填写 SUPABASE_URL'],
]

function friendly(message, fallback) {
  if (!message) return fallback
  for (const [re, text] of ERROR_RULES) {
    if (re.test(message)) return message.replace(re, text)
  }
  return message
}

/** 把 Supabase 的 user 归一化成应用内部使用的形状 */
function toAppSession(session) {
  if (!session || !session.user) return null
  const u = session.user
  const meta = u.user_metadata || {}
  const email = u.email || ''
  return {
    user: {
      id: u.id,
      email,
      name: meta.full_name || meta.name || (email ? email.split('@')[0] : '已登录'),
      avatarUrl: meta.avatar_url || '',
    },
  }
}

/* ---------------- 认证 ---------------- */

export async function readSession() {
  const c = getClient()
  if (!c) return { session: null, error: initError }
  try {
    const { data, error } = await c.auth.getSession()
    if (error) return { session: null, error: friendly(error.message, '读取登录状态失败') }
    return { session: toAppSession(data && data.session), error: '' }
  } catch (err) {
    return { session: null, error: friendly(err && err.message, '读取登录状态失败') }
  }
}

export async function signIn(email, password) {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    const { data, error } = await c.auth.signInWithPassword({ email, password })
    if (error) return { error: friendly(error.message, '登录失败') }
    return { session: toAppSession(data && data.session) }
  } catch (err) {
    return { error: friendly(err && err.message, '登录失败') }
  }
}

/**
 * 注册。
 * 若项目开启了「邮箱确认」，Supabase 不会直接返回 session，
 * 这里返回 needsConfirm，让界面提示用户去点邮件里的链接。
 */
export async function signUp(email, password) {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    const { data, error } = await c.auth.signUp({
      email,
      password,
      options: {
        // 显式指定回跳地址，邮件里的确认链接验证完会跳回当前站点，
        // 不再依赖后台那个默认的 localhost:3000。
        // 注意：这个域名必须出现在 Supabase 的 Redirect URLs 白名单里，
        // 否则会被忽略并退回 Site URL。
        emailRedirectTo: `${window.location.origin}/`,
      },
    })
    if (error) return { error: friendly(error.message, '注册失败') }
    if (!data || !data.session) return { needsConfirm: true, email }
    return { session: toAppSession(data.session) }
  } catch (err) {
    return { error: friendly(err && err.message, '注册失败') }
  }
}

export async function signOut() {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    const { error } = await c.auth.signOut()
    return { error: error ? friendly(error.message, '退出失败') : '' }
  } catch (err) {
    return { error: friendly(err && err.message, '退出失败') }
  }
}

/* ---------------- 数据 ---------------- */

export async function loadRemote() {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    // 不写 .eq('owner_id', ...)：RLS 已经保证只返回当前用户那一行
    const { data, error } = await c
      .from('nav_profiles')
      .select('payload, version, updated_at')
      .maybeSingle()

    if (error) return { error: friendly(error.message, '读取云端数据失败'), code: error.code }
    if (!data) return { data: null }

    return {
      data: {
        payload: data.payload,
        version: Number(data.version) || 0,
        updatedAt: data.updated_at,
      },
    }
  } catch (err) {
    return { error: friendly(err && err.message, '读取云端数据失败') }
  }
}

/**
 * 保存整份文档。baseVersion 是乐观锁：
 * 传 null 表示强制覆盖（冲突后用户确认以本机数据为准）。
 */
export async function saveRemote(payload, baseVersion) {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    const { data, error } = await c.rpc('save_nav_profile', {
      p_payload: payload,
      p_base_version: baseVersion == null ? null : baseVersion,
    })
    if (error) return { error: friendly(error.message, '保存失败'), code: error.code }
    const result = Array.isArray(data) ? data[0] : data
    return { data: result || null }
  } catch (err) {
    return { error: friendly(err && err.message, '保存失败') }
  }
}

/* ---------------- 公共推荐（管理员发布，所有人可见） ---------------- */

/**
 * 当前账号是否管理员。
 * 这里只用来决定「按钮要不要显示」，真正的权限由数据库的 RLS 判断，
 * 前端改代码也绕不过去。SQL 没跑过时返回 false，不影响其他功能。
 */
export async function checkAdmin() {
  const c = getClient()
  if (!c) return false
  try {
    const { data, error } = await c.rpc('is_nav_admin')
    if (error) return false
    return data === true
  } catch {
    return false
  }
}

/** 读取公开站点列表。anon 也有读权限，所以未登录同样能拿到。 */
export async function loadPublicSites() {
  const c = getClient()
  if (!c) return { sites: [] }
  try {
    const { data, error } = await c
      .from('nav_public_sites')
      .select('url, name, description, icon, color, category')
      .order('sort', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) return { sites: [], error: friendly(error.message, '读取公共站点失败') }

    return {
      sites: (data || []).map((row) => ({
        url: row.url,
        name: row.name,
        desc: row.description || '',
        icon: row.icon || '',
        color: row.color || '',
        category: row.category || '',
      })),
    }
  } catch (err) {
    return { sites: [], error: friendly(err && err.message, '读取公共站点失败') }
  }
}

/** 发布（或更新）一个公开站点，按 url 覆盖已有记录。 */
export async function publishSite(site, categoryName) {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    // 内嵌图标只保留小体积的：base64 图标会把公开列表撑大，
    // 而公开站点的图标本来就可以走 favicon 自动获取
    const icon = site.icon && site.icon.length <= 4096 ? site.icon : ''

    const { error } = await c.from('nav_public_sites').upsert(
      {
        url: site.url,
        name: site.name,
        description: site.desc || '',
        icon,
        color: site.color || '',
        category: categoryName || '',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'url' },
    )

    if (error) return { error: friendly(error.message, '发布失败') }
    return {}
  } catch (err) {
    return { error: friendly(err && err.message, '发布失败') }
  }
}

/** 取消公开。 */
export async function unpublishSite(url) {
  const c = getClient()
  if (!c) return { error: initError }
  try {
    const { error } = await c.from('nav_public_sites').delete().eq('url', url)
    if (error) return { error: friendly(error.message, '取消公开失败') }
    return {}
  } catch (err) {
    return { error: friendly(err && err.message, '取消公开失败') }
  }
}

/**
 * 订阅公开站点的变化。
 * 需要数据库把 nav_public_sites 加入 supabase_realtime 发布（见建表 SQL）。
 * 没开启时订阅不会报错、也不会触发，页面行为不受影响。
 * 返回取消订阅的函数。
 */
export function subscribePublicSites(onChange) {
  const c = getClient()
  if (!c || typeof c.channel !== 'function') return () => {}
  try {
    const channel = c
      .channel('nav-public-sites')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'nav_public_sites' },
        () => { onChange() },
      )
      .subscribe()

    return () => {
      try { c.removeChannel(channel) } catch { /* 忽略 */ }
    }
  } catch {
    return () => {}
  }
}
