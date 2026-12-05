-- The Double: profile details, social links and secure moderator deletion.
-- Apply after 202612050002_community_media_polls.sql in Supabase SQL Editor.

alter table public.profiles
  add column if not exists description text,
  add column if not exists telegram_url text,
  add column if not exists github_url text,
  add column if not exists discord_url text,
  add column if not exists max_url text;

alter table public.profiles
  drop constraint if exists profiles_description_length_check,
  add constraint profiles_description_length_check
    check (description is null or char_length(description) <= 500),
  drop constraint if exists profiles_telegram_url_check,
  add constraint profiles_telegram_url_check
    check (telegram_url is null or telegram_url ~* '^https://(t\.me|telegram\.me)/[a-z0-9_]{3,}$'),
  drop constraint if exists profiles_github_url_check,
  add constraint profiles_github_url_check
    check (github_url is null or github_url ~* '^https://github\.com/[a-z0-9](?:[a-z0-9-]{0,38})/?$'),
  drop constraint if exists profiles_discord_url_check,
  add constraint profiles_discord_url_check
    check (discord_url is null or discord_url ~* '^https://(discord\.com/users/[0-9]{17,20}|discord\.gg/[a-z0-9-]+)/?$'),
  drop constraint if exists profiles_max_url_check,
  add constraint profiles_max_url_check
    check (max_url is null or max_url ~* '^https://max\.ru/[a-z0-9_/-]+/?$');

-- Explicit allow-list of privileged users. A normal user cannot grant themselves a role.
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','moderator')),
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
drop policy if exists "Users can read their own role" on public.user_roles;
create policy "Users can read their own role"
  on public.user_roles for select to authenticated using (user_id = auth.uid());
revoke all on public.user_roles from anon, authenticated;
grant select on public.user_roles to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'admin'
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "Admins can delete any post" on public.posts;
create policy "Admins can delete any post"
  on public.posts for delete to authenticated
  using (public.is_admin());

-- Keep the existing owner-only update policy; add owner-only profile insertion
-- only if the project does not already have an equivalent policy.
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = user_id);

grant select, insert, update on public.profiles to authenticated;

-- To grant an administrator, run manually as the Supabase SQL editor owner:
-- insert into public.user_roles (user_id, role)
-- values ('AUTH_USER_UUID_HERE', 'admin')
-- on conflict (user_id) do update set role = excluded.role;

drop policy if exists "Admins can delete community media" on storage.objects;
create policy "Admins can delete community media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'community-media' and public.is_admin());

-- Public profile pages and their public posts can be viewed without signing in.
drop policy if exists "Public profiles are readable" on public.profiles;
create policy "Public profiles are readable"
  on public.profiles for select to anon, authenticated using (true);
grant select on public.profiles to anon;

drop policy if exists "Public community posts are readable" on public.posts;
create policy "Public community posts are readable"
  on public.posts for select to anon, authenticated using (true);
grant select on public.posts to anon;

drop policy if exists "Public polls are readable" on public.post_polls;
create policy "Public polls are readable"
  on public.post_polls for select to anon, authenticated using (true);
grant select on public.post_polls to anon;

drop policy if exists "Public poll options are readable" on public.poll_options;
create policy "Public poll options are readable"
  on public.poll_options for select to anon, authenticated using (true);
grant select on public.poll_options to anon;
