/* ============================================================
 * 需要你填写的两个值
 * 位置：Supabase 控制台 → Project Settings → API
 * ============================================================
 * SUPABASE_URL      形如 https://abcdefghijklmn.supabase.co
 * SUPABASE_ANON_KEY 形如 eyJhbGciOiJIUzI1NiIsInR5cCI6...
 *
 * 新版界面叫 Publishable key（sb_publishable_ 开头），
 * 旧版界面叫 anon public（eyJ 开头），指的都是同一个东西——前端专用。
 *
 * 同一页面还有 Secret key（sb_secret_ 开头 / 旧版 service_role），
 * 它会绕过全部 RLS 权限，只能给服务端用。填进前端会被 SDK 直接拒绝，
 * 报错 `Forbidden use of secret API key in browser`。
 * ============================================================ */

export const SUPABASE_URL = 'https://jzvtboebqsncdvssmykj.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_publishable_P3NpVjhjpJR6fI9z6AG1Gw_0iRSuNdB'

/** 两项都填了才算配置完成；没填时应用降级为「纯本地模式」，不会报错崩溃 */
export const isCloudConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)

/* ---------------- 本机缓存 key（与云端互不覆盖，仅作离线快照） ---------------- */
export const CACHE_KEY = 'nav.profile.snapshot'
export const CACHE_VERSION_KEY = 'nav.profile.version'
export const THEME_KEY = 'nav.theme'
export const RECENT_KEY = 'nav.recent'
export const ENGINE_KEY = 'nav.engine'
