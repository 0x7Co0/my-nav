/**
 * 数据结构与默认站点
 *
 * 一份"导航文档"的形态：
 *   { version, hot: [siteId...], categories: [{ id, name, sites: [site...] }] }
 *
 * 为什么用单文档而不是多张关系表：
 * 个人导航站数据量极小（几百条），一次请求拿全量最适合"离线优先"，
 * 版本号也天然支持多端同步的冲突检测。将来若要拆表也能按此结构导出。
 */

export const SCHEMA_VERSION = 1

let seq = 0
export function uid(prefix = 's') {
  seq += 1
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}`
}

export function normalizeUrl(input) {
  let url = String(input || '').trim()
  if (!url) return ''
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  try {
    const u = new URL(url)
    return u.href
  } catch {
    return ''
  }
}

export function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** 站点图标：优先用显式指定的图标，其次站点自身 favicon，最后首字母色块 */
export function iconSource(site) {
  if (site.icon) return site.icon
  const domain = getDomain(site.url)
  if (!domain) return ''
  return `https://${domain}/favicon.ico`
}

const PALETTE = [
  '#e8f0fe', '#fdeaea', '#e6f4ea', '#fdf1e0',
  '#f2e9fd', '#e0f2f1', '#fce8f1', '#eaeeff',
]

/** 同一站点永远得到同一个色块底纹，避免每次刷新颜色乱跳 */
export function siteColor(site) {
  if (site.color) return site.color
  const key = site.id || site.url || site.name || ''
  let h = 0
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export function normalizeSite(raw) {
  if (!raw || typeof raw !== 'object') return null
  const url = normalizeUrl(raw.url)
  if (!url) return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    name: String(raw.name || getDomain(url) || '未命名'),
    url,
    desc: String(raw.desc || ''),
    py: String(raw.py || ''),
    icon: typeof raw.icon === 'string' ? raw.icon : '',
    color: typeof raw.color === 'string' ? raw.color : '',
  }
}

export function normalizeProfile(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const categories = Array.isArray(source.categories) ? source.categories : []
  const seen = new Set()
  const normalizedCats = categories.map((cat, index) => {
    const sites = (Array.isArray(cat && cat.sites) ? cat.sites : [])
      .map(normalizeSite)
      .filter(Boolean)
      .filter((site) => {
        if (seen.has(site.id)) return false
        seen.add(site.id)
        return true
      })
    return {
      id: cat && typeof cat.id === 'string' && cat.id ? cat.id : `c${index}`,
      name: cat && typeof cat.name === 'string' && cat.name ? cat.name : '未命名分类',
      sites,
    }
  })

  const allIds = new Set(normalizedCats.flatMap((c) => c.sites.map((s) => s.id)))
  const hot = (Array.isArray(source.hot) ? source.hot : [])
    .filter((id) => typeof id === 'string' && allIds.has(id))
    .filter((id, i, arr) => arr.indexOf(id) === i)
    .slice(0, 24)

  // 最近访问：随文档一起同步，取最近 12 个，已删除的站点自动剔除
  const recent = (Array.isArray(source.recent) ? source.recent : [])
    .filter((id) => typeof id === 'string' && allIds.has(id))
    .filter((id, i, arr) => arr.indexOf(id) === i)
    .slice(0, 12)

  return { version: SCHEMA_VERSION, hot, recent, categories: normalizedCats }
}

export function flattenSites(profile) {
  return profile.categories.flatMap((cat) =>
    cat.sites.map((site) => ({ ...site, categoryId: cat.id, categoryName: cat.name })),
  )
}

export function findSite(profile, id) {
  for (const cat of profile.categories) {
    const site = cat.sites.find((s) => s.id === id)
    if (site) return { site, category: cat }
  }
  return null
}

export function countSites(profile) {
  return profile.categories.reduce((sum, cat) => sum + cat.sites.length, 0)
}

const s = (id, name, url, desc, py = '') => ({ id, name, url, desc, py })

export const DEFAULT_PROFILE = normalizeProfile({
  hot: ['github', 'google', 'zhihu', 'bilibili', 'chatgpt', 'feishu', 'juejin', 'notion'],
  categories: [
    {
      id: 'dev',
      name: '开发工具',
      sites: [
        s('github', 'GitHub', 'https://github.com', '代码托管与协作', 'github gh dm'),
        s('stackoverflow', 'Stack Overflow', 'https://stackoverflow.com', '技术问答社区', 'stackoverflow so'),
        s('mdn', 'MDN', 'https://developer.mozilla.org', 'Web 开发文档', 'mdn wendang'),
        s('npm', 'npm', 'https://www.npmjs.com', 'JavaScript 包仓库', 'npm bao'),
        s('caniuse', 'Can I use', 'https://caniuse.com', '浏览器兼容性查询', 'caniuse jr'),
        s('codepen', 'CodePen', 'https://codepen.io', '在线前端实验场', 'codepen'),
        s('vercel', 'Vercel', 'https://vercel.com', '前端部署平台', 'vercel bs'),
        s('devto', 'dev.to', 'https://dev.to', '开发者社区', 'devto shequ'),
      ],
    },
    {
      id: 'ai',
      name: 'AI 工具',
      sites: [
        s('chatgpt', 'ChatGPT', 'https://chatgpt.com', 'OpenAI 对话助手', 'chatgpt gpt ai'),
        s('claude', 'Claude', 'https://claude.ai', 'Anthropic 对话助手', 'claude ai'),
        s('gemini', 'Gemini', 'https://gemini.google.com', 'Google 对话助手', 'gemini ai'),
        s('deepseek', 'DeepSeek', 'https://chat.deepseek.com', '国产大模型对话', 'deepseek ds ai'),
        s('kimi', 'Kimi', 'https://kimi.moonshot.cn', '月之暗面长文本助手', 'kimi ai'),
        s('tongyi', '通义千问', 'https://tongyi.aliyun.com', '阿里大模型', 'tongyi ty qianwen'),
        s('doubao', '豆包', 'https://www.doubao.com', '字节跳动 AI 助手', 'doubao db'),
        s('huggingface', 'Hugging Face', 'https://huggingface.co', '开源模型与数据集', 'huggingface hf'),
      ],
    },
    {
      id: 'daily',
      name: '常用服务',
      sites: [
        s('google', 'Google', 'https://www.google.com', '搜索引擎', 'google gg'),
        s('baidu', '百度', 'https://www.baidu.com', '搜索引擎', 'baidu bd'),
        s('bing', 'Bing', 'https://www.bing.com', '微软搜索', 'bing'),
        s('zhihu', '知乎', 'https://www.zhihu.com', '问答社区', 'zhihu zh wenda'),
        s('weibo', '微博', 'https://weibo.com', '社交平台', 'weibo wb'),
        s('taobao', '淘宝', 'https://www.taobao.com', '电商购物', 'taobao tb gouwu'),
        s('jd', '京东', 'https://www.jd.com', '电商购物', 'jingdong jd'),
        s('rail12306', '铁路 12306', 'https://www.12306.cn', '火车票购买', '12306 huoche tie'),
      ],
    },
    {
      id: 'learn',
      name: '学习资料',
      sites: [
        s('juejin', '掘金', 'https://juejin.cn', '中文技术社区', 'juejin jj'),
        s('sspai', '少数派', 'https://sspai.com', '效率工具与生活方式', 'sspai shaoshupai'),
        s('ruanyifeng', '阮一峰的网络日志', 'https://www.ruanyifeng.com/blog/', '技术随笔与周刊', 'ruanyifeng ryf'),
        s('wikipedia', '维基百科', 'https://zh.wikipedia.org', '自由百科全书', 'wikipedia wiki baike'),
        s('coursera', 'Coursera', 'https://www.coursera.org', '在线课程', 'coursera kecheng'),
        s('w3school', 'W3School', 'https://www.w3school.com.cn', '前端入门教程', 'w3school jc'),
      ],
    },
    {
      id: 'media',
      name: '影音娱乐',
      sites: [
        s('bilibili', '哔哩哔哩', 'https://www.bilibili.com', '视频弹幕网站', 'bilibili bili bzhan'),
        s('youtube', 'YouTube', 'https://www.youtube.com', '视频平台', 'youtube yt shipin'),
        s('netflix', 'Netflix', 'https://www.netflix.com', '流媒体影视', 'netflix'),
        s('music163', '网易云音乐', 'https://music.163.com', '音乐播放', 'wangyiyun music yy'),
        s('douban', '豆瓣', 'https://www.douban.com', '书影音标记', 'douban db'),
        s('spotify', 'Spotify', 'https://open.spotify.com', '音乐流媒体', 'spotify yinyue'),
      ],
    },
    {
      id: 'work',
      name: '效率办公',
      sites: [
        s('notion', 'Notion', 'https://www.notion.so', '笔记与知识库', 'notion bj'),
        s('feishu', '飞书', 'https://www.feishu.cn', '协作办公套件', 'feishu fs lark'),
        s('yuque', '语雀', 'https://www.yuque.com', '文档与知识管理', 'yuque yq wendang'),
        s('docsqq', '腾讯文档', 'https://docs.qq.com', '在线协作文档', 'tengxunwendang docs txwd'),
        s('processon', 'ProcessOn', 'https://www.processon.com', '在线流程图', 'processon lct'),
        s('figma', 'Figma', 'https://www.figma.com', '界面设计协作', 'figma sj'),
      ],
    },
  ],
})

/* ---------------- 搜索引擎 ---------------- */

/**
 * 前缀用于在搜索框里快速指定引擎，例如「g vue」= 用 Google 搜 vue。
 * 匹配时取最长前缀，所以 b 是百度、bi 是 Bing、bili 是 B 站。
 */
export const SEARCH_ENGINES = [
  {
    id: 'baidu', name: '百度', short: '百', color: '#2932e1',
    prefixes: ['b', 'bd'],
    template: 'https://www.baidu.com/s?wd=%s',
  },
  {
    id: 'google', name: 'Google', short: 'G', color: '#4285f4',
    prefixes: ['g'],
    template: 'https://www.google.com/search?q=%s',
  },
  {
    id: 'bing', name: 'Bing', short: 'B', color: '#0b7c8f',
    prefixes: ['bi'],
    template: 'https://www.bing.com/search?q=%s',
  },
  {
    id: 'github', name: 'GitHub', short: 'GH', color: '#24292f',
    prefixes: ['gh'],
    template: 'https://github.com/search?q=%s&type=repositories',
  },
  {
    id: 'zhihu', name: '知乎', short: '知', color: '#0084ff',
    prefixes: ['zh', 'z'],
    template: 'https://www.zhihu.com/search?type=content&q=%s',
  },
  {
    id: 'bilibili', name: 'B 站', short: '哔', color: '#fb7299',
    prefixes: ['bili', 'v'],
    template: 'https://search.bilibili.com/all?keyword=%s',
  },
  {
    id: 'wiki', name: '维基', short: 'W', color: '#54595d',
    prefixes: ['w'],
    template: 'https://zh.wikipedia.org/w/index.php?search=%s',
  },
]

export const DEFAULT_ENGINE_ID = 'baidu'

export function getEngine(id) {
  return SEARCH_ENGINES.find((engine) => engine.id === id) || SEARCH_ENGINES[0]
}

/* ---------------- 新增站点时的名称推断 ---------------- */

/**
 * 域名 → 已知站点名。
 * 用内置站点自动建表，粘贴 github.com 能得到「GitHub」，粘贴 zhihu.com 能得到「知乎」。
 */
const DOMAIN_NAME_MAP = (() => {
  const map = new Map()
  for (const category of DEFAULT_PROFILE.categories) {
    for (const site of category.sites) {
      const domain = getDomain(site.url)
      if (domain && !map.has(domain)) map.set(domain, site.name)
    }
  }
  return map
})()

/**
 * 从网址猜一个站点名：命中内置词典就用原名，否则取主域名并首字母大写。
 * 只是省一次手动输入，填错了用户自己改就行。
 */
export function guessNameFromUrl(input) {
  // 用户可能直接粘 github.com，先补全协议再解析
  const domain = getDomain(normalizeUrl(input))
  if (!domain) return ''

  const known = DOMAIN_NAME_MAP.get(domain)
  if (known) return known

  const parts = domain.split('.')
  // 处理 co.uk / com.cn 这类双段后缀
  const isDoubleTld = parts.length >= 3 && /^(com|co|net|org|gov|edu|ac)$/i.test(parts[parts.length - 2])
  const core = isDoubleTld ? parts[parts.length - 3] : parts[parts.length - 2]

  if (!core || core.length < 2) return ''
  return core.charAt(0).toUpperCase() + core.slice(1)
}
