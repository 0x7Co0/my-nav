import * as store from './store.js'
import { createUI } from './ui.js'
import * as editor from './editor.js'
import { parseBookmarks } from './bookmark.js'
import { findSite } from './data.js'
import { THEME_KEY } from './config.js'

/* ---------------- 主题 ---------------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  try { localStorage.setItem(THEME_KEY, theme) } catch { /* 忽略 */ }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#101216' : '#f7f8fa')
}

function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function initTheme() {
  let saved = ''
  try { saved = localStorage.getItem(THEME_KEY) || '' } catch { /* 忽略 */ }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
  applyTheme(saved || (prefersDark ? 'dark' : 'light'))
}

/* ---------------- 行为 ---------------- */

function handleLogin(email, password) {
  return store.login(email, password)
}

function handleRegister(email, password) {
  return store.register(email, password)
}

async function handleLogout() {
  await store.logout()
  editor.toast('已退出登录，数据仍保存在本机')
}

function openSite(id) {
  const state = store.getState()
  const found = findSite(state.profile, id)
  if (!found) return
  // 先打开，保证在用户手势的同步上下文里，不被拦截
  window.open(found.site.url, '_blank', 'noopener')
  store.recordVisit(id)
}

function editSite(id) {
  const state = store.getState()
  const found = findSite(state.profile, id)
  if (!found) return
  editor.siteForm({
    site: found.site,
    categories: state.profile.categories,
    defaultCategoryId: found.category.id,
    onSubmit(data) {
      const result = store.updateSite(id, {
        name: data.name,
        url: data.url,
        desc: data.desc,
        py: data.py,
        icon: data.icon,
      })
      if (result.error) return result
      if (data.categoryId && data.categoryId !== found.category.id) {
        store.moveSite(id, data.categoryId, null)
      }
      editor.toast('已保存')
      return {}
    },
  })
}

function addSite(categoryId) {
  const state = store.getState()
  editor.siteForm({
    categories: state.profile.categories,
    defaultCategoryId: categoryId || state.profile.categories[0]?.id,
    onSubmit(data) {
      const result = store.addSite(data.categoryId, {
        name: data.name,
        url: data.url,
        desc: data.desc,
        py: data.py,
        icon: data.icon,
      })
      if (result.error) return result
      editor.toast('已添加')
      return {}
    },
  })
}

async function deleteSite(id) {
  const state = store.getState()
  const found = findSite(state.profile, id)
  if (!found) return
  const ok = await editor.confirmDialog({
    title: '删除站点',
    message: `确定删除「${found.site.name}」吗？删除后会同步到所有已登录的设备。`,
    danger: true,
    okText: '删除',
  })
  if (!ok) return
  const result = store.deleteSite(id)
  if (result.error) editor.toast(result.error, true)
  else editor.toast('已删除')
}

function toggleHot(id) {
  const result = store.toggleHot(id)
  if (result.error) { editor.toast(result.error, true); return }
  editor.toast(result.hot ? '已加入常去' : '已移出常去')
}

async function togglePublish(id) {
  const result = await store.togglePublish(id)
  if (result.error) { editor.toast(result.error, true); return }
  editor.toast(result.published ? '已设为公开，所有人可见' : '已取消公开')
}

async function unpublishByUrl(url) {
  const result = await store.unpublishByUrl(url)
  if (result.error) { editor.toast(result.error, true); return }
  editor.toast('已取消公开')
}

function addCategory() {
  editor.promptDialog({
    title: '新建分类',
    label: '分类名称',
    placeholder: '例如 开发工具',
    onSubmit(name) {
      const result = store.addCategory(name)
      if (result.error) return result
      editor.toast('已创建分类')
      return {}
    },
  })
}

function editCategory(id) {
  const state = store.getState()
  const cat = state.profile.categories.find((c) => c.id === id)
  if (!cat) return
  editor.promptDialog({
    title: '重命名分类',
    label: '分类名称',
    value: cat.name,
    onSubmit(name) {
      const result = store.renameCategory(id, name)
      if (result.error) return result
      editor.toast('已重命名')
      return {}
    },
  })
}

async function deleteCategory(id) {
  const state = store.getState()
  const cat = state.profile.categories.find((c) => c.id === id)
  if (!cat) return
  const ok = await editor.confirmDialog({
    title: '删除分类',
    message: `「${cat.name}」下的 ${cat.sites.length} 个站点会一并删除，且同步到所有设备。确定继续吗？`,
    danger: true,
    okText: '删除分类',
  })
  if (!ok) return
  const result = store.deleteCategory(id)
  if (result.error) editor.toast(result.error, true)
  else editor.toast('已删除分类')
}

function handleImport(html) {
  const parsed = parseBookmarks(html)
  if (parsed.error) return parsed
  const { added, skipped } = store.importSites(parsed.items)
  if (!added) {
    editor.toast(`没有新增站点（${skipped} 个已存在）`, true)
    return {}
  }
  editor.toast(`导入 ${added} 个站点${skipped ? `，跳过 ${skipped} 个重复项` : ''}`)
  return {}
}

async function openImport() {
  editor.importDialog({ onImport: handleImport })
}

function openExport() {
  editor.exportDialog({
    json: store.exportJson(),
    onCopy: () => editor.toast('已复制到剪贴板'),
  })
}

function openBookmarklet() {
  editor.bookmarkletDialog({ origin: location.origin })
}

/**
 * 处理「一键添加」入口：
 *   ?add=<url>&title=<t>  来自书签小工具，预填地址和标题
 *   ?action=add           来自 PWA 快捷方式，打开空白表单
 */
function handleQuickAdd() {
  const params = new URLSearchParams(location.search)
  const url = params.get('add')
  const action = params.get('action')
  if (!url && action !== 'add') return

  const title = params.get('title') || ''
  // 先清掉 query，避免刷新时重复弹窗
  history.replaceState(null, '', location.pathname + location.hash)

  const categories = store.getState().profile.categories
  if (!categories.length) {
    editor.toast('请先新建一个分类', true)
    return
  }

  editor.siteForm({
    site: url ? { name: title.slice(0, 60), url } : undefined,
    categories,
    defaultCategoryId: categories[0].id,
    onSubmit(data) {
      const result = store.addSite(data.categoryId, {
        name: data.name,
        url: data.url,
        desc: data.desc,
        py: data.py,
        icon: data.icon,
      })
      if (result.error) return result
      editor.toast('已添加')
      return {}
    },
  })
}

async function resetAll() {
  const ok = await editor.confirmDialog({
    title: '恢复默认站点',
    message: '当前所有分类和站点会被内置示例替换，且同步到云端。这一步不能撤销，建议先导出备份。',
    danger: true,
    okText: '恢复默认',
  })
  if (!ok) return
  store.resetToDefault()
  editor.toast('已恢复默认数据')
}

/* ---------------- 组装 ---------------- */

const handlers = {
  onOpenSite: openSite,
  onEditSite: editSite,
  onDeleteSite: deleteSite,
  onToggleHot: toggleHot,
  onTogglePublish: togglePublish,
  onUnpublish: unpublishByUrl,
  onAddSite: addSite,
  onAddCategory: addCategory,
  onEditCategory: editCategory,
  onDeleteCategory: deleteCategory,
  onSelectCategory: (id) => {
    store.setActiveCategory(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  },
  onReorderHot: (from, to) => store.reorderHot(from, to),
  onReorderCategory: (fromId, toId, after) => {
    const result = store.reorderCategory(fromId, toId, after)
    if (result && result.error) editor.toast(result.error, true)
  },
  onMoveSite: (siteId, categoryId, beforeId) => {
    const result = store.moveSite(siteId, categoryId, beforeId)
    if (result.error) editor.toast(result.error, true)
  },
  onToggleEdit: () => {
    const next = !store.getState().editing
    store.setEditing(next)
    if (next) editor.toast('编辑模式：可添加、修改、删除站点，拖动常去区可排序')
  },
  onAccount: () => {
    const state = store.getState()
    editor.accountDialog({
      user: state.user,
      syncState: state.syncState,
      authError: state.authError,
      cloudReady: state.cloudReady,
      onLogin: handleLogin,
      onRegister: handleRegister,
      onLogout: handleLogout,
    })
  },
  onTheme: () => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
  onRetrySync: () => { void store.refreshSync() },
}

initTheme()

const ui = createUI(handlers)

/* 编辑模式下的工具行 */
const footer = document.querySelector('.footer')
const syncStateEl = document.getElementById('sync-state')
const tools = document.createElement('span')
tools.className = 'footer-tools'
footer.insertBefore(tools, syncStateEl)

/**
 * 页脚是固定定位的，主区底部必须留出它的高度，否则最后一行会被盖住。
 * 这个高度不是常量：编辑模式会多插四个按钮，窄屏还会换行，所以实测后写进
 * CSS 变量 --footer-h，由样式里的 calc() 引用。
 */
function syncFooterHeight() {
  const h = Math.round(footer.getBoundingClientRect().height)
  if (h > 0) document.documentElement.style.setProperty('--footer-h', `${h}px`)
}

syncFooterHeight()
window.addEventListener('load', syncFooterHeight)
window.addEventListener('resize', syncFooterHeight)
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(syncFooterHeight).observe(footer)
}

/**
 * 重试所有加载失败的站点图标。
 * 加时间戳参数是为了绕开浏览器缓存——否则会把上一次的 404 结果直接复用。
 */
function refreshIcons() {
  const imgs = document.querySelectorAll('.site-icon img')
  let retried = 0

  imgs.forEach((img) => {
    if (!img.classList.contains('is-broken')) return
    const raw = img.getAttribute('src') || ''
    if (!raw || raw.startsWith('data:')) return
    try {
      const url = new URL(raw, location.href)
      url.searchParams.set('_r', String(Date.now()))
      img.classList.remove('is-broken')
      img.src = url.toString()
      retried += 1
    } catch {
      /* 跳过非法地址 */
    }
  })

  if (retried) editor.toast(`正在重试 ${retried} 个图标`)
  else editor.toast('所有图标都正常')
}

function renderTools(editing) {
  tools.hidden = !editing
  if (!editing) { tools.innerHTML = ''; return }
  tools.innerHTML = `
    <button class="footer-btn" data-tool="quickadd">快速添加</button>
    <button class="footer-btn" data-tool="icons">刷新图标</button>
    <button class="footer-btn" data-tool="import">导入书签</button>
    <button class="footer-btn" data-tool="export">导出备份</button>
    <button class="footer-btn" data-tool="reset">恢复默认</button>`
  tools.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.tool === 'quickadd') openBookmarklet()
      if (btn.dataset.tool === 'icons') refreshIcons()
      if (btn.dataset.tool === 'import') void openImport()
      if (btn.dataset.tool === 'export') openExport()
      if (btn.dataset.tool === 'reset') void resetAll()
    })
  })
}

store.subscribe((state) => {
  ui.render(state)
  renderTools(state.editing)
})

/* ---------------- 快捷键 ---------------- */

document.addEventListener('keydown', (event) => {
  const target = event.target
  const typing = target && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  )

  const isSlash = event.key === '/' && !typing
  const isCmdK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
  if (isSlash || isCmdK) {
    event.preventDefault()
    ui.focusSearch()
    return
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    handlers.onToggleEdit()
    return
  }

  if (typing) return

  if (event.key === 'Escape') { ui.clearSearch(); return }

  if (/^[1-9]$/.test(event.key)) {
    const cats = store.getState().profile.categories
    const target2 = cats[Number(event.key) - 1]
    if (target2) store.setActiveCategory(target2.id)
  }
})

/* ---------------- 启动 ---------------- */

ui.render(store.getState())
renderTools(false)

/* 首屏已渲染，撤掉启动守卫 */
const bootGuard = document.getElementById('boot-guard')
if (bootGuard) {
  bootGuard.classList.add('is-done')
  setTimeout(() => bootGuard.remove(), 320)
}
window.__NAV_READY__ = true

store.boot().then(() => {
  const state = store.getState()
  if (state.conflictNotice) {
    editor.toast('云端有较新的数据，已用本机版本覆盖')
    store.clearConflictNotice()
  }
  handleQuickAdd()
})

/* 注册 Service Worker：让站点可安装、可离线打开 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 注册失败（如非 HTTPS）不影响正常使用
    })
  })
}
