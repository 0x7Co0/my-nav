/**
 * 搜索：前缀解析 + 站内打分
 *
 * 设计原则：搜索框既要在自己的收藏里找，也要能直接搜全网。
 * 用户输入「g vue」时意图很明确——别去收藏里翻了，直接 Google。
 */
import { SEARCH_ENGINES, getDomain } from './data.js'

/** 按前缀找引擎，取最长匹配（b 百度 / bi Bing / bili B 站） */
export function findEngineByPrefix(token) {
  const t = String(token || '').toLowerCase()
  if (!t) return null
  let matched = null
  let matchedLen = 0
  for (const engine of SEARCH_ENGINES) {
    for (const prefix of engine.prefixes) {
      if (t === prefix && prefix.length > matchedLen) {
        matched = engine
        matchedLen = prefix.length
      }
    }
  }
  return matched
}

/**
 * 解析输入框内容
 *   "g vue"  → { engine: Google, keyword: 'vue', viaPrefix: true }
 *   "vue"    → { engine: fallback, keyword: 'vue', viaPrefix: false }
 */
export function resolveQuery(raw, fallbackEngine) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { engine: fallbackEngine, keyword: '', viaPrefix: false }

  const spaceAt = trimmed.search(/\s/)
  if (spaceAt > 0) {
    const engine = findEngineByPrefix(trimmed.slice(0, spaceAt))
    if (engine) {
      return {
        engine,
        keyword: trimmed.slice(spaceAt + 1).trim(),
        viaPrefix: true,
      }
    }
  }
  return { engine: fallbackEngine, keyword: trimmed, viaPrefix: false }
}

export function buildSearchUrl(engine, keyword) {
  if (!engine || !keyword) return ''
  return engine.template.replace('%s', encodeURIComponent(keyword))
}

/**
 * 站内匹配打分：0 表示不匹配，分数越高排序越靠前。
 * 名称前缀命中 > 名称包含 > 关键词 > 域名 > 描述。
 */
export function scoreSite(site, keyword) {
  if (!keyword) return 1
  const k = keyword.toLowerCase()
  const name = (site.name || '').toLowerCase()
  const py = (site.py || '').toLowerCase()
  const desc = (site.desc || '').toLowerCase()
  const domain = getDomain(site.url || '').toLowerCase()

  if (name === k) return 100
  if (name.startsWith(k)) return 92
  if (name.includes(k)) return 84
  if (py.split(/\s+/).some((token) => token && token.startsWith(k))) return 76
  if (py.includes(k)) return 68
  if (domain.startsWith(k)) return 62
  if (domain.includes(k)) return 56
  if (desc.includes(k)) return 48
  return 0
}
