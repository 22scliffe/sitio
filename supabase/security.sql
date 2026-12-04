-- Sitio: security hardening (December 2026). Safe to run more than once. Run in Supabase → SQL Editor.
-- The last query lists anything still worth a look (an empty result is good).

-- 1. One-time login codes (?hs=…) now come from secure randomness, and expired codes are cleared on every use.
create or replace function public.sitio_handoff_put(rt text) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  delete from sitio_handoff where created_at < now() - interval '2 hours';
  c := replace(gen_random_uuid()::text, '-', '');
  insert into sitio_handoff (code, rt) values (c, rt);
  return c;
end $$;

create or replace function public.sitio_handoff_take(c text) returns text
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  delete from sitio_handoff where created_at < now() - interval '2 hours';
  delete from sitio_handoff where code = c returning rt into r;
  return r;
end $$;
revoke all on function public.sitio_handoff_put(text), public.sitio_handoff_take(text) from public, anon, authenticated;
grant execute on function public.sitio_handoff_put(text) to authenticated;
grant execute on function public.sitio_handoff_take(text) to anon, authenticated;

-- 2. Logged-out visitors can't write to any table directly (Sitio only writes when you're logged in).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon', t);
  end loop;
end $$;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon;

-- 3. Size limits, so nobody can fill the free database (5 MB per account's data, 500 KB per shared link).
--    NOT VALID: existing rows are left alone; new saves are checked.
do $$
begin
  if to_regclass('public.sitio_data') is not null and not exists (select 1 from pg_constraint where conname = 'sitio_data_size') then
    alter table public.sitio_data add constraint sitio_data_size check (pg_column_size(data) < 5000000) not valid;
  end if;
  if to_regclass('public.sitio_shares') is not null and not exists (select 1 from pg_constraint where conname = 'sitio_shares_size') then
    alter table public.sitio_shares add constraint sitio_shares_size check (pg_column_size(data) < 500000) not valid;
  end if;
end $$;

-- 4. Memory photos: JPEG only, 10 MB at most (the app always uploads small JPEGs).
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg'], public = false where id = 'memories';

-- 5. Check: anything listed here is worth a look. No rows = all good.
select 'table without row security' as issue, c.relname::text as what
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
union all
select 'view (can bypass row security)', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
union all
select 'security definer function without a fixed search_path', p.proname::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')
union all
select 'logged-out visitors can call this definer function (check it is meant to be public)', p.proname::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
    and p.prorettype <> 'trigger'::regtype
    and p.proname not in ('sitio_handoff_take', 'sitio_check_invite', 'sitio_username_available', 'sitio_get_share')
union all
select 'public storage bucket', id::text from storage.buckets where public
union all
-- Delete account: every table that points at a login must be cleared when the account is deleted
select 'deleting an account would leave this behind (link to the login is not ON DELETE CASCADE / SET NULL)',
       c.conrelid::regclass::text || '.' || (select string_agg(attname, ',') from pg_attribute where attrelid = c.conrelid and attnum = any(c.conkey))
  from pg_constraint c where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype not in ('c', 'n')
union all
select 'Delete account does not remove the login itself', 'sitio_delete_me'
  where exists (select 1 from pg_proc where proname = 'sitio_delete_me')
    and not exists (select 1 from pg_proc where proname = 'sitio_delete_me' and prosrc ~* 'delete\s+from\s+auth\.users')
union all
select 'user data table with no link to the login (rows would stay after Delete account)', t.table_name::text
  from information_schema.columns t
  where t.table_schema = 'public' and t.column_name in ('user_id', 'owner') and t.data_type = 'uuid'
    and not exists (select 1 from pg_constraint c where c.contype = 'f' and c.conrelid = (quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))::regclass
                    and c.confrelid = 'auth.users'::regclass)
    and not exists (select 1 from pg_proc where proname = 'sitio_delete_me' and prosrc ~* ('from\s+(public\.)?' || t.table_name))
union all
select 'username claim has no format check on the server', 'sitio_claim_username'
  where exists (select 1 from pg_proc where proname = 'sitio_claim_username')
    and not exists (select 1 from pg_proc where proname = 'sitio_claim_username' and prosrc ~ '~')
union all
select 'table with row security but no policies (fine if only functions use it)', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
    and false; -- switch to true to see these too
