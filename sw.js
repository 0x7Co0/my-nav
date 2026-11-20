/**
 * Service Worker · 只做两件事
 *   1. 让站点可离线打开（导航站离线时依然能看收藏）
 *   2. 保证不会看到旧版本代码
 *
 * 策略：全部 network-first，网络失败才回落到缓存。
 * 为什么不缓存优先：缓存优先会导致你改了代码、部署了、但本地还是旧的，
 * 这类「明明改了怎么没变」的问题排查起来非常费时。
 */

const VERSION = 'nav-v1'
const CACHE = `${VERSION}-assets`

const PRECACHE = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/main.js',
  '/js/config.js',
  '/js/cloud.js',
  '/js/data.js',
  '/js/store.js',
  '/js/ui.js',
  '/js/editor.js',
  '/js/bookmark.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // 逐个添加，避免某个文件 404 导致整个安装失败
      await Promise.all(
        PRECACHE.map((url) => cache.add(url).catch(() => undefined)),
      )
      await self.skipWaiting()
    }),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request

  // 只处理同源的 GET，Supabase 等跨域请求一律放行
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined)
        }
        return response
      })
      .catch(async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        // 页面导航失败时回落到首页，避免离线打开是浏览器错误页
        if (request.mode === 'navigate') {
          const shell = await caches.match('/index.html')
          if (shell) return shell
        }
        return Response.error()
      }),
  )
})
