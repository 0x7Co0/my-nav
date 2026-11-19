/**
 * 浏览器书签（Netscape Bookmark File）解析
 *
 * 导出的 HTML 结构大致是：
 *   <DT><H3>文件夹</H3>
 *   <DL><p>
 *     <DT><A HREF="..." ICON="data:image/png;base64,...">名称</A>
 *   </DL><p>
 * 标签普遍不闭合，用 DOMParser 会解析变形，所以这里按行扫描并维护文件夹栈。
 */

const ROOT_NAMES = new Set([
  '书签栏', '书签', '其他书签', '移动设备书签',
  'bookmarks bar', 'bookmarks toolbar', 'bookmarks', 'other bookmarks',
  'favorites bar', 'favorites', '收藏夹栏', '收藏夹',
])

function decodeEntities(input) {
  const ta = document.createElement('textarea')
  ta.innerHTML = input
  return ta.value
}

function parseAttrs(raw) {
  const attrs = {}
  const re = /([A-Za-z_][\w-]*)\s*=\s*"([^"]*)"/g
  let match
  while ((match = re.exec(raw)) !== null) {
    attrs[match[1].toUpperCase()] = match[2]
  }
  return attrs
}

function isUsableUrl(url) {
  if (!url) return false
  if (!/^https?:\/\//i.test(url)) return false
  // 跳过浏览器内部页与占位书签
  if (/^(https?:\/\/)?(localhost|127\.0\.0\.1)/i.test(url) && url.includes('place:')) return false
  return true
}

export function parseBookmarks(html) {
  if (typeof html !== 'string' || html.length < 20) {
    return { error: '内容看起来不是书签文件' }
  }
  if (!/NETSCAPE-Bookmark-file|<DL/i.test(html)) {
    return { error: '没有识别到书签结构，请确认导出的是 HTML 格式书签文件' }
  }

  const items = []
  const folderStack = []
  let pendingName = ''
  let total = 0

  // <DL> 与 </DL> 严格配对决定层级深度；<H3> 只是给紧随其后的 DL 命名。
  const tokenRe = /<DL\b[^>]*>|<\/DL>|<DT>\s*<H3[^>]*>([\s\S]*?)<\/H3>|<DT>\s*<A\b([^>]*)>([\s\S]*?)<\/A>/gi

  let match
  while ((match = tokenRe.exec(html)) !== null) {
    const token = match[0]
    const [, folderName, attrRaw, linkText] = match

    if (/^<\/DL/i.test(token)) {
      folderStack.pop()
      pendingName = ''
      continue
    }

    if (/^<DL/i.test(token)) {
      folderStack.push(pendingName)
      pendingName = ''
      continue
    }

    if (folderName !== undefined) {
      let name = decodeEntities(folderName).trim()
      // 根级容器不算分类
      if (ROOT_NAMES.has(name.toLowerCase())) name = ''
      pendingName = name.slice(0, 20)
      continue
    }

    total += 1
    const attrs = parseAttrs(attrRaw || '')
    // HREF 里的 & 在 HTML 属性中写作 &amp;，不解码会得到坏链接
    const url = decodeEntities(attrs.HREF || '').trim()
    if (!isUsableUrl(url)) continue

    let name = decodeEntities(linkText || '').trim()
    if (!name) {
      try { name = new URL(url).hostname.replace(/^www\./, '') } catch { name = url }
    }

    // 取最近一层非空文件夹名当分类
    let categoryName = ''
    for (let i = folderStack.length - 1; i >= 0; i -= 1) {
      if (folderStack[i]) { categoryName = folderStack[i]; break }
    }

    let icon = attrs.ICON || ''
    // 控制单条体积，过大的内嵌图标直接丢弃（会退回 favicon / 首字母）
    if (icon.length > 12000) icon = ''
    if (icon && !icon.startsWith('data:image/')) icon = ''

    items.push({
      name: name.slice(0, 60),
      url,
      desc: '',
      icon,
      categoryName,
    })
  }

  if (!items.length) {
    return { error: '没有解析到可用的书签，可能是空文件或格式不受支持' }
  }

  return { items, total, withIcon: items.filter((i) => i.icon).length }
}
