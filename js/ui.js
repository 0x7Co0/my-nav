/**
 * 渲染层
 * 数据量很小，整棵结构直接重建；搜索走独立的 applyFilter，避免输入时丢焦点。
 */
import {
  iconSource, siteColor, flattenSites,
  SEARCH_ENGINES, DEFAULT_ENGINE_ID, getEngine,
} from './data.js'
import { resolveQuery, buildSearchUrl, scoreSite } from './search.js'
import { ENGINE_KEY } from './config.js'

const $ = (sel, root = document) => root.querySelector(sel)

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function iconHtml(site) {
  const src = iconSource(site)
  const letter = (site.name || '?').trim().charAt(0) || '?'
  return `<span class="site-icon" style="--ic:${siteColor(site)}">${
    src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''
  }<span class="fallback">${esc(letter)}</span></span>`
}

const ICON_EDIT = '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>'
const ICON_TRASH = '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>'
const ICON_STAR = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"/></svg>'
const ICON_PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M5 12h14"/></svg>'
const ICON_GLOBE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><ellipse cx="12" cy="12" rx="4" ry="9"/></svg>'

/** 仅用于比较「这个网址是否已公开」，不影响实际链接 */
const urlKey = (url) => String(url || '').trim().replace(/\/+$/, '').toLowerCase()

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

export function createUI(handlers) {
  const el = {
    hotGrid: $('#hot-grid'),
    hotMeta: $('#hot-meta'),
    hotSection: $('.hot-section'),
    publicSection: $('#public-section'),
    publicGrid: $('#public-grid'),
    publicMeta: $('#public-meta'),
    tabs: $('#tabs'),
    categories: $('#categories'),
    empty: $('#empty-state'),
    emptyKw: $('#empty-kw'),
    emptyBadge: $('#empty-badge'),
    emptyEngine: $('#empty-engine'),
    emptySearchBtn: $('#empty-search-btn'),
    emptyEngines: $('#empty-engines'),
    search: $('#search-input'),
    searchClear: $('#search-clear'),
    engineBar: $('#engine-bar'),
    accountName: $('#account-name'),
    accountAvatar: $('#account-avatar'),
    sync: $('#sync-state'),
    editBtn: $('#btn-edit'),
    themeBtn: $('#btn-theme'),
    accountBtn: $('#btn-account'),
  }

  let query = ''
  let parsed = { engine: null, keyword: '', viaPrefix: false }
  let engineId = readEngineId()
  let dragId = null
  let dragSiteId = null
  let snapshot = null
  let recentSection = null
  let siteIndex = null

  /* ---------- 搜索引擎 ---------- */

  function readEngineId() {
    try {
      const saved = localStorage.getItem(ENGINE_KEY)
      if (saved && SEARCH_ENGINES.some((engine) => engine.id === saved)) return saved
    } catch { /* 忽略 */ }
    return DEFAULT_ENGINE_ID
  }

  const currentEngine = () => getEngine(engineId)

  /** 前缀指定的引擎优先于用户默认选择 */
  function activeEngine() {
    return (parsed.viaPrefix && parsed.engine) ? parsed.engine : currentEngine()
  }

  function renderEngineBar() {
    const active = activeEngine()
    el.engineBar.innerHTML = SEARCH_ENGINES.map((engine) => `
      <button class="engine-tab ${engine.id === active.id ? 'is-active' : ''}"
              data-engine="${esc(engine.id)}" role="tab"
              aria-selected="${engine.id === active.id}" type="button">
        <span class="engine-badge" style="--ec:${engine.color}">${esc(engine.short)}</span>
        <span class="engine-tab-name">${esc(engine.name)}</span>
      </button>`).join('')
  }

  /** 输入过程中只切换选中态，避免整行重建造成闪烁 */
  function syncEngineBar() {
    const activeId = activeEngine().id
    el.engineBar.querySelectorAll('.engine-tab').forEach((tab) => {
      const on = tab.dataset.engine === activeId
      tab.classList.toggle('is-active', on)
      tab.setAttribute('aria-selected', String(on))
    })
  }

  function setEngine(id) {
    if (!SEARCH_ENGINES.some((engine) => engine.id === id)) return
    engineId = id
    try { localStorage.setItem(ENGINE_KEY, id) } catch { /* 忽略 */ }

    // 手动点选时去掉输入里的前缀，否则高亮和用户的选择会打架
    if (parsed.viaPrefix) {
      query = parsed.keyword
      el.search.value = query
      el.searchClear.hidden = !query.trim()
    }

    parsed = resolveQuery(query, currentEngine())
    renderEngineBar()
    applyFilter()
    el.search.focus()
  }

  el.engineBar.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-engine]')
    if (!tab) return
    setEngine(tab.dataset.engine)
  })

  /* ---------- 搜索 ---------- */

  function buildSiteIndex() {
    const map = new Map()
    if (!snapshot) return map
    for (const site of flattenSites(snapshot.profile)) map.set(site.id, site)
    // 公共站点也参与搜索，用 pub: 前缀区分，避免和用户自己的站点 id 撞车
    for (const site of snapshot.publicSites || []) {
      map.set(`pub:${site.url}`, {
        id: `pub:${site.url}`,
        name: site.name,
        url: site.url,
        desc: site.desc || site.category || '',
        py: '',
      })
    }
    return map
  }

  function goSearch(engine, keyword) {
    const url = buildSearchUrl(engine, keyword)
    if (url) window.open(url, '_blank', 'noopener')
  }

  /** 站内命中里分数最高的那个（含公共站点） */
  function bestMatchId(keyword) {
    if (!siteIndex) siteIndex = buildSiteIndex()
    let bestId = ''
    let bestScore = 0
    const cards = [
      ...el.categories.querySelectorAll('.site-card'),
      ...(el.publicGrid ? el.publicGrid.querySelectorAll('.site-card') : []),
    ]
    cards.forEach((card) => {
      if (card.hidden) return
      const site = siteIndex.get(card.dataset.id)
      if (!site) return
      const score = scoreSite(site, keyword)
      if (score > bestScore) {
        bestScore = score
        bestId = card.dataset.id
      }
    })
    return bestId
  }

  /**
   * Enter 的统一出口：
   *   有前缀（g vue）  → 直接用该引擎搜
   *   站内有匹配        → 打开最高分的站点
   *   站内无匹配        → 交给搜索引擎
   *   Shift+Enter      → 强制走搜索引擎
   */
  function openFirstOrSearch(forceSearch) {
    const keyword = parsed.keyword
    if (!keyword) return

    if (!forceSearch && !parsed.viaPrefix) {
      const bestId = bestMatchId(keyword)
      if (bestId) {
        // 公共站点的 id 形如 pub:https://...，不在用户自己的 profile 里
        if (bestId.startsWith('pub:')) window.open(bestId.slice(4), '_blank', 'noopener')
        else handlers.onOpenSite(bestId)
        return
      }
    }
    goSearch(parsed.engine || currentEngine(), keyword)
  }

  function updateParsed() {
    parsed = resolveQuery(query, currentEngine())
    syncEngineBar()
    renderEmptyState()
  }

  function renderEmptyState() {
    const engine = activeEngine()
    const keyword = parsed.keyword
    if (!keyword) return

    el.emptyKw.textContent = keyword
    el.emptyBadge.textContent = engine.short
    el.emptyBadge.style.setProperty('--ec', engine.color)
    el.emptyEngine.textContent = engine.name

    el.emptyEngines.innerHTML = SEARCH_ENGINES
      .filter((item) => item.id !== engine.id)
      .slice(0, 5)
      .map((item) => `<button class="engine-chip" data-engine="${esc(item.id)}" type="button">
          <span class="engine-badge" style="--ec:${item.color}">${esc(item.short)}</span>
          <span>${esc(item.name)}</span>
        </button>`)
      .join('')
  }

  el.search.addEventListener('input', () => {
    query = el.search.value
    el.searchClear.hidden = !query.trim()
    siteIndex = null
    updateParsed()
    applyFilter()
  })

  el.search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      clearSearch()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      openFirstOrSearch(event.shiftKey)
    }
  })

  el.searchClear.addEventListener('click', clearSearch)

  el.emptySearchBtn.addEventListener('click', () => {
    goSearch(parsed.engine || currentEngine(), parsed.keyword)
  })

  el.emptyEngines.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-engine]')
    if (!chip) return
    goSearch(getEngine(chip.dataset.engine), parsed.keyword)
  })

  function clearSearch() {
    el.search.value = ''
    query = ''
    parsed = { engine: null, keyword: '', viaPrefix: false }
    el.searchClear.hidden = true
    siteIndex = null
    renderEngineBar()
    applyFilter()
    el.search.focus()
  }

  /* ---------- 事件：图标加载失败降级 ---------- */
  const onImgError = (event) => {
    const img = event.target
    if (img && img.tagName === 'IMG') img.classList.add('is-broken')
  }
  el.categories.addEventListener('error', onImgError, true)
  el.hotGrid.addEventListener('error', onImgError, true)
  if (el.publicGrid) el.publicGrid.addEventListener('error', onImgError, true)

  /* ---------- 事件：公共推荐 ---------- */
  if (el.publicGrid) {
    el.publicGrid.addEventListener('click', (event) => {
      const card = event.target.closest('.site-card')
      if (!card || !card.dataset.url) return
      event.preventDefault()
      window.open(card.dataset.url, '_blank', 'noopener')
    })

    el.publicGrid.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const card = event.target.closest('.site-card')
      if (!card || !card.dataset.url) return
      event.preventDefault()
      window.open(card.dataset.url, '_blank', 'noopener')
    })
  }

  /* ---------- 事件：常去区 ---------- */
  el.hotGrid.addEventListener('click', (event) => {
    const item = event.target.closest('.hot-item')
    if (!item) return
    event.preventDefault()
    if (dragId) return
    handlers.onOpenSite(item.dataset.id)
  })

  el.hotGrid.addEventListener('dragstart', (event) => {
    const item = event.target.closest('.hot-item')
    if (!item || !snapshot || !snapshot.editing) { event.preventDefault(); return }
    dragId = item.dataset.id
    item.classList.add('dragging')
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', dragId)
  })

  el.hotGrid.addEventListener('dragend', () => {
    dragId = null
    el.hotGrid.querySelectorAll('.dragging, .drop-hint').forEach((n) => {
      n.classList.remove('dragging', 'drop-hint')
    })
  })

  el.hotGrid.addEventListener('dragover', (event) => {
    if (!dragId) return
    const item = event.target.closest('.hot-item')
    if (!item || item.dataset.id === dragId) return
    event.preventDefault()
    el.hotGrid.querySelectorAll('.drop-hint').forEach((n) => n.classList.remove('drop-hint'))
    item.classList.add('drop-hint')
  })

  el.hotGrid.addEventListener('drop', (event) => {
    const item = event.target.closest('.hot-item')
    if (!item || !dragId || item.dataset.id === dragId) return
    event.preventDefault()
    handlers.onReorderHot(dragId, item.dataset.id)
  })

  /* ---------- 事件：分类区 ---------- */
  el.categories.addEventListener('click', (event) => {
    const actionBtn = event.target.closest('.mini-btn')
    if (actionBtn) {
      event.preventDefault()
      event.stopPropagation()
      const id = actionBtn.dataset.site || actionBtn.dataset.cat
      const act = actionBtn.dataset.act
      if (act === 'edit' && actionBtn.dataset.site) handlers.onEditSite(id)
      if (act === 'delete' && actionBtn.dataset.site) handlers.onDeleteSite(id)
      if (act === 'star' && actionBtn.dataset.site) handlers.onToggleHot(id)
      if (act === 'publish' && actionBtn.dataset.site) handlers.onTogglePublish(id)
      if (act === 'rename-cat') handlers.onEditCategory(id)
      if (act === 'delete-cat') handlers.onDeleteCategory(id)
      return
    }

    const addCatBtn = event.target.closest('.add-cat-tile')
    if (addCatBtn) {
      event.preventDefault()
      handlers.onAddCategory()
      return
    }

    const addBtn = event.target.closest('.add-card')
    if (addBtn) {
      event.preventDefault()
      handlers.onAddSite(addBtn.dataset.cat)
      return
    }

    const card = event.target.closest('.site-card')
    if (card) {
      event.preventDefault()
      handlers.onOpenSite(card.dataset.id)
    }
  })

  /* ---------- 事件：分类内与跨分类拖拽 ---------- */

  function clearCardHints() {
    el.categories
      .querySelectorAll('.drop-before, .drop-after, .drop-into')
      .forEach((node) => node.classList.remove('drop-before', 'drop-after', 'drop-into'))
  }

  el.categories.addEventListener('dragstart', (event) => {
    const card = event.target.closest('.site-card')
    if (!card || !snapshot || !snapshot.editing) {
      event.preventDefault()
      return
    }
    dragSiteId = card.dataset.id
    card.classList.add('dragging')
    hideCardTip()
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', dragSiteId)
  })

  el.categories.addEventListener('dragend', () => {
    dragSiteId = null
    el.categories.querySelectorAll('.dragging').forEach((node) => node.classList.remove('dragging'))
    clearCardHints()
  })

  el.categories.addEventListener('dragover', (event) => {
    if (!dragSiteId) return
    const grid = event.target.closest('.cat-grid')
    if (!grid) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    clearCardHints()

    const card = event.target.closest('.site-card')
    if (card && card.dataset.id !== dragSiteId) {
      const rect = card.getBoundingClientRect()
      const after = event.clientX > rect.left + rect.width / 2
      card.classList.add(after ? 'drop-after' : 'drop-before')
    } else {
      grid.classList.add('drop-into')
    }
  })

  el.categories.addEventListener('drop', (event) => {
    if (!dragSiteId) return
    const grid = event.target.closest('.cat-grid')
    if (!grid) return
    event.preventDefault()

    const block = grid.closest('.cat-block')
    const targetCategoryId = block ? block.dataset.cat : ''
    const card = event.target.closest('.site-card')

    // 落点在卡片左半边 → 插到它前面；右半边 → 插到它后面
    let beforeId = null
    if (card && card.dataset.id !== dragSiteId) {
      const rect = card.getBoundingClientRect()
      const after = event.clientX > rect.left + rect.width / 2
      if (after) {
        const next = card.nextElementSibling
        beforeId = next && next.classList.contains('site-card') ? next.dataset.id : null
      } else {
        beforeId = card.dataset.id
      }
    }

    const movingId = dragSiteId
    dragSiteId = null
    clearCardHints()
    el.categories.querySelectorAll('.dragging').forEach((node) => node.classList.remove('dragging'))

    if (!targetCategoryId || !movingId) return
    handlers.onMoveSite(movingId, targetCategoryId, beforeId)
  })

  /* ---------- 事件：卡片悬浮显示被截断的内容 ---------- */

  let tipCard = null
  let tipTimer = 0

  function isTruncated(node) {
    return Boolean(node) && node.scrollWidth > node.clientWidth + 1
  }

  function hideCardTip() {
    const tip = document.getElementById('card-tip')
    if (!tip) return
    tip.classList.remove('is-on')
    clearTimeout(tipTimer)
    tipTimer = setTimeout(() => { tip.hidden = true }, 150)
  }

  function showCardTip(card) {
    const tip = document.getElementById('card-tip')
    if (!tip) return
    const nameEl = card.querySelector('.site-name')
    const descEl = card.querySelector('.site-desc')

    // 只有真的被截断时才提示，否则是多余打扰
    if (!isTruncated(nameEl) && !isTruncated(descEl)) {
      hideCardTip()
      return
    }

    clearTimeout(tipTimer)
    const name = nameEl ? nameEl.textContent : ''
    const desc = descEl ? descEl.textContent : ''
    tip.innerHTML = `<b>${esc(name)}</b>${esc(desc)}`
    tip.hidden = false
    tip.style.visibility = 'hidden'
    tip.classList.add('is-on')

    const rect = card.getBoundingClientRect()
    const tipW = tip.offsetWidth
    const tipH = tip.offsetHeight
    let left = rect.left + rect.width / 2 - tipW / 2
    left = Math.max(8, Math.min(left, window.innerWidth - tipW - 8))
    let top = rect.bottom + 8
    if (top + tipH > window.innerHeight - 8) top = rect.top - tipH - 8

    tip.style.left = `${left}px`
    tip.style.top = `${Math.max(8, top)}px`
    tip.style.visibility = ''
  }

  el.categories.addEventListener('mouseover', (event) => {
    const card = event.target.closest('.site-card')
    if (card === tipCard) return
    tipCard = card
    // 编辑模式下鼠标在忙着拖拽，不弹提示
    if (!card || (snapshot && snapshot.editing)) {
      hideCardTip()
      return
    }
    showCardTip(card)
  })

  el.categories.addEventListener('mouseleave', () => {
    tipCard = null
    hideCardTip()
  })

  window.addEventListener('scroll', () => {
    tipCard = null
    hideCardTip()
  }, { passive: true })

  /* ---------- 事件：分类 tab ---------- */
  el.tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab')
    if (!tab) return
    if (tab.dataset.cat === '__add') { handlers.onAddCategory(); return }
    handlers.onSelectCategory(tab.dataset.cat)
  })

  /* ---------- 事件：分类标签拖拽排序 ---------- */

  let dragTabId = null

  const isMovableTab = (tab) => Boolean(tab)
    && tab.dataset.cat !== 'all'
    && tab.dataset.cat !== '__add'

  function clearTabHints() {
    el.tabs
      .querySelectorAll('.drop-before, .drop-after')
      .forEach((node) => node.classList.remove('drop-before', 'drop-after'))
  }

  el.tabs.addEventListener('dragstart', (event) => {
    const tab = event.target.closest('.tab')
    if (!tab || !snapshot || !snapshot.editing || !isMovableTab(tab)) {
      event.preventDefault()
      return
    }
    dragTabId = tab.dataset.cat
    tab.classList.add('dragging')
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', dragTabId)
  })

  el.tabs.addEventListener('dragend', () => {
    dragTabId = null
    el.tabs.querySelectorAll('.dragging').forEach((node) => node.classList.remove('dragging'))
    clearTabHints()
  })

  el.tabs.addEventListener('dragover', (event) => {
    if (!dragTabId) return
    const tab = event.target.closest('.tab')
    if (!tab || !isMovableTab(tab) || tab.dataset.cat === dragTabId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    clearTabHints()
    const rect = tab.getBoundingClientRect()
    const after = event.clientX > rect.left + rect.width / 2
    tab.classList.add(after ? 'drop-after' : 'drop-before')
  })

  el.tabs.addEventListener('drop', (event) => {
    if (!dragTabId) return
    const tab = event.target.closest('.tab')
    if (!tab || !isMovableTab(tab)) return
    event.preventDefault()

    const rect = tab.getBoundingClientRect()
    const after = event.clientX > rect.left + rect.width / 2
    const movingId = dragTabId
    const targetId = tab.dataset.cat

    dragTabId = null
    el.tabs.querySelectorAll('.dragging').forEach((node) => node.classList.remove('dragging'))
    clearTabHints()

    if (movingId === targetId) return
    handlers.onReorderCategory(movingId, targetId, after)
  })

  el.editBtn.addEventListener('click', () => handlers.onToggleEdit())
  el.themeBtn.addEventListener('click', () => handlers.onTheme())
  el.accountBtn.addEventListener('click', () => handlers.onAccount())

  /* ---------- 渲染 ---------- */
  function renderHot(state) {
    const { profile } = state
    const index = new Map(flattenSites(profile).map((s) => [s.id, s]))
    const items = profile.hot.map((id) => index.get(id)).filter(Boolean)

    el.hotMeta.textContent = items.length
      ? `${items.length} 个${state.editing ? ' · 拖动可排序' : ''}`
      : '点击编辑按钮，把常用站点加到这里'

    el.hotGrid.innerHTML = items.map((site) => `
      <a class="hot-item" href="${esc(site.url)}" data-id="${esc(site.id)}"
         ${state.editing ? 'draggable="true"' : ''} title="${esc(site.name)}">
        <span class="hot-tile">${iconHtml(site)}</span>
        <span class="hot-name">${esc(site.name)}</span>
      </a>`).join('')
  }

  function renderRecent(state) {
    if (!recentSection) {
      recentSection = document.createElement('section')
      recentSection.className = 'section recent-section'
      recentSection.hidden = true
      // 这个区块是动态创建的，必须单独绑一次，否则 favicon 404 时图片会留成空白块
      recentSection.addEventListener('error', onImgError, true)
      el.hotSection.after(recentSection)
    }
    const index = new Map(flattenSites(state.profile).map((s) => [s.id, s]))
    const items = (state.profile.recent || []).map((id) => index.get(id)).filter(Boolean).slice(0, 8)
    recentSection.hidden = items.length === 0
    recentSection.dataset.empty = items.length ? '0' : '1'
    if (!items.length) { recentSection.innerHTML = ''; return }

    const scope = state.user ? '随账号同步' : '仅本机'
    recentSection.innerHTML = `
      <div class="section-head"><h2>最近访问</h2><span class="section-meta">自动记录 · ${scope}</span></div>
      <div class="recent-row">${items.map((site) => `
        <a class="recent-chip" href="${esc(site.url)}" data-id="${esc(site.id)}">
          ${iconHtml(site)}<span>${esc(site.name)}</span>
        </a>`).join('')}
      </div>`

    recentSection.querySelectorAll('.recent-chip').forEach((chip) => {
      chip.addEventListener('click', (event) => {
        event.preventDefault()
        handlers.onOpenSite(chip.dataset.id)
      })
    })
  }

  function renderPublic(state) {
    if (!el.publicSection || !el.publicGrid) return
    const sites = state.publicSites || []

    el.publicSection.hidden = sites.length === 0
    if (!sites.length) {
      el.publicGrid.innerHTML = ''
      el.publicMeta.textContent = ''
      return
    }

    el.publicMeta.textContent = state.isAdmin
      ? `${sites.length} 个 · 管理员可发布或取消`
      : `${sites.length} 个 · 所有人可见`

    el.publicGrid.innerHTML = sites.map((site) => {
      const card = {
        id: `pub:${site.url}`,
        name: site.name,
        url: site.url,
        desc: site.desc || site.category || '',
        icon: site.icon,
        color: site.color,
      }
      return `
        <div class="site-card public-card" data-id="${esc(card.id)}" data-url="${esc(site.url)}"
             data-search="${esc([site.name, site.url, site.desc, site.category].join(' ').toLowerCase())}"
             role="link" tabindex="0">
          ${iconHtml(card)}
          <span class="site-text">
            <span class="site-name">${esc(site.name)}</span>
            <span class="site-desc">${esc(site.desc || site.category || hostOf(site.url))}</span>
          </span>
          <span class="card-go" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>
          </span>
        </div>`
    }).join('')
  }

  function renderTabs(state) {
    const total = state.profile.categories.reduce((sum, c) => sum + c.sites.length, 0)
    const tabs = [
      `<button class="tab ${state.activeCategory === 'all' ? 'is-active' : ''}" data-cat="all">
        全部<span class="tab-count">${total}</span></button>`,
      ...state.profile.categories.map((cat) => `
        <button class="tab ${state.activeCategory === cat.id ? 'is-active' : ''}" data-cat="${esc(cat.id)}"
                ${state.editing ? 'draggable="true"' : ''}>
          ${esc(cat.name)}<span class="tab-count">${cat.sites.length}</span></button>`),
    ]
    if (state.editing) tabs.push('<button class="tab tab-add" data-cat="__add">+ 分类</button>')
    el.tabs.innerHTML = tabs.join('')
  }

  function renderCategories(state) {
    const { editing, activeCategory } = state

    const blocks = state.profile.categories.map((cat) => {
      const actions = editing
        ? `<span class="cat-actions">
             <button class="mini-btn" data-act="rename-cat" data-cat="${esc(cat.id)}" title="重命名分类">${ICON_EDIT}</button>
             <button class="mini-btn danger" data-act="delete-cat" data-cat="${esc(cat.id)}" title="删除分类">${ICON_TRASH}</button>
           </span>`
        : ''

      const publicKeys = new Set((state.publicSites || []).map((item) => urlKey(item.url)))

      const cards = cat.sites.map((site) => {
        const isHot = state.profile.hot.includes(site.id)
        const isPublic = publicKeys.has(urlKey(site.url))
        return `
        <div class="site-card" data-id="${esc(site.id)}" data-cat="${esc(cat.id)}"
             role="link" tabindex="0" ${editing ? 'draggable="true"' : ''}>
          ${iconHtml(site)}
          <span class="site-text">
            <span class="site-name">${esc(site.name)}</span>
            <span class="site-desc">${esc(site.desc || (site.url ? new URL(site.url).hostname : ''))}</span>
          </span>
          <span class="card-go" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>
          </span>
          <span class="card-actions">
            <button class="mini-btn ${isHot ? 'is-on' : ''}" data-act="star" data-site="${esc(site.id)}" title="${isHot ? '取消常去' : '加入常去'}">${ICON_STAR}</button>
            ${state.isAdmin ? `<button class="mini-btn ${isPublic ? 'is-on' : ''}" data-act="publish" data-site="${esc(site.id)}" title="${isPublic ? '取消公开' : '设为公开'}">${ICON_GLOBE}</button>` : ''}
            <button class="mini-btn" data-act="edit" data-site="${esc(site.id)}" title="编辑">${ICON_EDIT}</button>
            <button class="mini-btn danger" data-act="delete" data-site="${esc(site.id)}" title="删除">${ICON_TRASH}</button>
          </span>
        </div>`
      }).join('')

      const addCard = editing
        ? `<button class="add-card" data-cat="${esc(cat.id)}">${ICON_PLUS} 添加站点</button>`
        : ''

      return `
        <section class="cat-block" data-cat="${esc(cat.id)}" ${activeCategory === 'all' || activeCategory === cat.id ? '' : 'hidden'}>
          <h3 class="cat-title">${esc(cat.name)}${actions}</h3>
          <div class="cat-grid">${cards}${addCard}</div>
        </section>`
    }).join('')

    const emptyState = `
      <div class="empty-state">
        <p class="empty-title">还没有任何分类</p>
        <p class="empty-hint">点击右上角编辑按钮，或点下方「新建分类」开始</p>
      </div>`

    const addCategoryBlock = editing
      ? `<section class="add-cat-row">
           <button class="add-cat-tile" data-act="add-cat">${ICON_PLUS} 新建分类</button>
         </section>`
      : ''

    el.categories.innerHTML = (blocks || emptyState) + addCategoryBlock

    el.categories.querySelectorAll('.site-card').forEach((card) => {
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          handlers.onOpenSite(card.dataset.id)
        }
      })
    })
  }

  function renderChrome(state) {
    document.body.classList.toggle('editing', state.editing)
    document.body.classList.toggle('is-admin', Boolean(state.isAdmin))
    el.editBtn.classList.toggle('is-active', state.editing)

    const user = state.user
    el.accountName.textContent = user ? (user.name || '已登录') : '未登录'
    const initial = user && user.name ? user.name.trim().charAt(0) : '?'
    el.accountAvatar.innerHTML = user && user.avatarUrl
      ? `<img src="${esc(user.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
      : esc(initial)

    const map = {
      local: state.cloudReady
        ? '未登录 · 数据只存在这台设备'
        : '未配置云端 · 数据只存在这台设备',
      syncing: '同步中…',
      synced: '已同步到云端',
      pending: '等待同步…',
      error: '同步失败，点击重试',
    }
    el.sync.textContent = map[state.syncState] || ''
    el.sync.style.cursor = state.syncState === 'error' ? 'pointer' : 'default'
    el.sync.onclick = state.syncState === 'error' ? () => handlers.onRetrySync() : null
  }

  function applyFilter() {
    const keyword = parsed.keyword
    const hasQuery = Boolean(keyword)
    if (hasQuery && !siteIndex) siteIndex = buildSiteIndex()

    const isHit = (node) => {
      if (!hasQuery) return true
      const site = siteIndex.get(node.dataset.id)
      return Boolean(site) && scoreSite(site, keyword) > 0
    }

    let visible = 0
    el.categories.querySelectorAll('.cat-block').forEach((block) => {
      let shown = 0
      block.querySelectorAll('.site-card').forEach((card) => {
        const hit = isHit(card)
        card.hidden = !hit
        if (hit) shown += 1
      })
      const addBtn = block.querySelector('.add-card')
      if (addBtn) addBtn.hidden = hasQuery
      const catAllowed = snapshot
        ? snapshot.activeCategory === 'all' || snapshot.activeCategory === block.dataset.cat
        : true
      block.hidden = !(catAllowed && (shown > 0 || Boolean(snapshot && snapshot.editing)))
      visible += shown
    })

    el.hotGrid.querySelectorAll('.hot-item').forEach((item) => {
      item.hidden = !isHit(item)
    })

    const addCatRow = el.categories.querySelector('.add-cat-row')
    if (addCatRow) addCatRow.hidden = hasQuery

    el.hotSection.hidden = hasQuery && !el.hotGrid.querySelector('.hot-item:not([hidden])')
    if (recentSection) recentSection.hidden = hasQuery || recentSection.dataset.empty === '1'

    // 公共推荐同样参与搜索过滤；它是独立区块，不跟随分类 tab 切换
    if (el.publicGrid && el.publicSection) {
      let publicShown = 0
      el.publicGrid.querySelectorAll('.site-card').forEach((card) => {
        const hit = isHit(card)
        card.hidden = !hit
        if (hit) publicShown += 1
      })
      el.publicSection.hidden = publicShown === 0
      visible += publicShown
    }

    el.empty.hidden = !hasQuery || visible > 0
  }

  function render(state) {
    snapshot = state
    siteIndex = null
    renderHot(state)
    renderRecent(state)
    renderPublic(state)
    renderTabs(state)
    renderCategories(state)
    renderChrome(state)
    renderEngineBar()
    applyFilter()
  }

  return {
    render,
    applyFilter,
    clearSearch,
    focusSearch: () => { el.search.focus(); el.search.select() },
    getQuery: () => query,
    getEl: () => el,
  }
}
