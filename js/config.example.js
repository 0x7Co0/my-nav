/**
 * 配置模板 —— 仓库里只保存这份文件，真实值由构建时注入
 *
 * 真实密钥不写进仓库，改由部署平台提供：
 *   Cloudflare Pages → 项目 → Settings → Variables and Secrets
 *     SUPABASE_URL        （Plaintext 即可）
 *     SUPABASE_ANON_KEY   （选 Secret 加密存储）
 *   构建命令：node build.mjs
 *
 * 本地开发：直接复制本文件为 js/config.js 并填入自己的值
 * （js/config.js 已被 .gitignore 忽略，不会提交）
 */

export const SUPABASE_URL = '__SUPABASE_URL__'
export const SUPABASE_ANON_KEY = '__SUPABASE_ANON_KEY__'

/**
 * 两项都填了、且没有被占位符顶掉，才算配置完成。
 * 未配置时整个应用降级为「纯本地模式」，不会报错崩溃。
 */
export const isCloudConfigured = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.startsWith('__'),
)

/* ---------------- 本机缓存 key（与云端互不覆盖，仅作离线快照） ---------------- */
export const CACHE_KEY = 'nav.profile.snapshot'
export const CACHE_VERSION_KEY = 'nav.profile.version'
export const THEME_KEY = 'nav.theme'
export const RECENT_KEY = 'nav.recent'
export const ENGINE_KEY = 'nav.engine'
