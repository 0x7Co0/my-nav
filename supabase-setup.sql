-- ============================================================
-- 个人导航站 · Supabase 初始化脚本
-- 用法：Supabase 控制台 → SQL Editor → New query → 粘贴全部 → Run
-- 可重复执行，不会因为表已存在而报错
-- ============================================================

-- 1. 数据表：一个用户一行，整份导航数据存在 payload 里
create table if not exists public.nav_profiles (
  owner_id   uuid        primary key default auth.uid()
                         references auth.users(id) on delete cascade,
  payload    jsonb       not null default '{}'::jsonb,
  version    bigint      not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.nav_profiles is '个人导航站：每行是一份完整的导航数据快照';
comment on column public.nav_profiles.version is '乐观锁版本号，每次写入 +1';


-- 2. 开启行级安全：默认全部拒绝，只放行下面策略允许的行
alter table public.nav_profiles enable row level security;

-- 同一个用户只能读写自己那一行
drop policy if exists nav_profiles_select on public.nav_profiles;
create policy nav_profiles_select on public.nav_profiles
  for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists nav_profiles_insert on public.nav_profiles;
create policy nav_profiles_insert on public.nav_profiles
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists nav_profiles_update on public.nav_profiles;
create policy nav_profiles_update on public.nav_profiles
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists nav_profiles_delete on public.nav_profiles;
create policy nav_profiles_delete on public.nav_profiles
  for delete to authenticated
  using (owner_id = auth.uid());


-- 3. 带乐观锁的保存函数
--    p_base_version 为 null 时强制覆盖；
--    与当前版本不一致时返回 conflict=true，由前端决定是否覆盖。
--    整个函数在一条语句里完成读-判-写，避免两台设备同时保存时互相覆盖。
create or replace function public.save_nav_profile(
  p_payload      jsonb,
  p_base_version bigint default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_cur bigint;
  v_new bigint;
begin
  if v_uid is null then
    raise exception '请先登录' using errcode = '42501';
  end if;

  -- 锁住当前行，保证并发写的顺序性
  select version into v_cur
    from public.nav_profiles
   where owner_id = auth.uid()
     for update;

  if v_cur is null then
    insert into public.nav_profiles (owner_id, payload, version, updated_at)
    values (auth.uid(), p_payload, 1, now());
    return jsonb_build_object('version', 1, 'conflict', false);
  end if;

  if p_base_version is not null and p_base_version <> v_cur then
    return jsonb_build_object('version', v_cur, 'conflict', true);
  end if;

  v_new := v_cur + 1;
  update public.nav_profiles
     set payload = p_payload,
         version = v_new,
         updated_at = now()
   where owner_id = auth.uid();

  return jsonb_build_object('version', v_new, 'conflict', false);
end;
$$;


-- 4. 权限：只给登录用户执行，匿名角色一律不给
revoke all on function public.save_nav_profile(jsonb, bigint) from public, anon;
grant execute on function public.save_nav_profile(jsonb, bigint) to authenticated;


-- ============================================================
-- 执行完可以用这句自检，返回两行说明表和函数都在
-- ============================================================
-- select tablename from pg_tables where schemaname = 'public' and tablename = 'nav_profiles';
-- select proname from pg_proc where proname = 'save_nav_profile';
