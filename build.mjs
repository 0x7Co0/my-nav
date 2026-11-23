/**
 * 构建脚本：把环境变量写进 js/config.js
 *
 * 为什么需要它：静态站点的 JS 会完整下载到浏览器，任何「打包进前端」的值
 * 都不是秘密。这一步做的是「配置与代码分离」——仓库里只留占位符，
 * 真实值由部署平台的环境变量提供。这样仓库即使公开也不含凭证。
 *
 * 关键约束：无论环境变量是否存在，都必须产出 js/config.js。
 * 因为 index.html 会引用它，文件缺失会导致整个应用白屏。
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const TEMPLATE = 'js/config.example.js'
const TARGET = 'js/config.js'

const url = (process.env.SUPABASE_URL || '').trim()
const key = (process.env.SUPABASE_ANON_KEY || '').trim()

// 本地开发场景：没设环境变量，且已有手填的 config.js，就保持原样
if (!url && !key && existsSync(TARGET)) {
  console.log('[build] 未提供环境变量，沿用现有的 js/config.js')
  process.exit(0)
}

// 防呆：secret key 会绕过全部 RLS，绝不能进前端
if (key.startsWith('sb_secret_')) {
  console.error('[build] 失败：SUPABASE_ANON_KEY 填的是 secret key。')
  console.error('[build] 它会绕过全部权限检查，只能用于服务端。请改用 publishable key。')
  process.exit(1)
}

if (!url || !key) {
  console.warn('[build] 警告：云端配置不完整，站点将以纯本地模式运行（不同步）')
}

const escapeForJs = (value) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

const output = readFileSync(TEMPLATE, 'utf8')
  .replace('__SUPABASE_URL__', escapeForJs(url))
  .replace('__SUPABASE_ANON_KEY__', escapeForJs(key))

writeFileSync(TARGET, output, 'utf8')

console.log(`[build] 已生成 ${TARGET}`)
console.log(`[build] 云端功能：${url && key ? '已启用' : '未启用（纯本地模式）'}`)
