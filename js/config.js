/* ============================================================
 * 需要你填写的两个值
 * 位置：Supabase 控制台 → Project Settings → API
 * ============================================================
 * SUPABASE_URL      形如 https://abcdefghijklmn.supabase.co
 * SUPABASE_ANON_KEY 形如 eyJhbGciOiJIUzI1NiIsInR5cCI6...
 *
 * 填 anon public key，不要填 service_role key。
 * anon key 放在前端是安全的——真正的权限由数据库的 RLS 策略控制。
 * service_role 会绕过 RLS，绝不能出现在前端代码里。
 * ============================================================ */

export const SUPABASE_URL = 'https://jzvtboebqsncdvssmykj.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_secret_wj9i_MQeubXG1-or4GQGuw_uDC2xO-h'

/** 两项都填了才算配置完成；没填时应用降级为「纯本地模式」，不会报错崩溃 */
export const isCloudConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)

/* ---------------- 本机缓存 key（与云端互不覆盖，仅作离线快照） ---------------- */
export const CACHE_KEY = 'nav.profile.snapshot'
export const CACHE_VERSION_KEY = 'nav.profile.version'
export const THEME_KEY = 'nav.theme'
export const RECENT_KEY = 'nav.recent'
