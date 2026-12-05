create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.literature (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  genre text,
  description text,
  content text,
  source_url text,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

alter table public.user_roles enable row level security;
alter table public.literature enable row level security;

drop policy if exists "Users can read their own role" on public.user_roles;
create policy "Users can read their own role"
on public.user_roles for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Published literature is readable" on public.literature;
create policy "Published literature is readable"
on public.literature for select
to anon, authenticated
using (published = true or (select public.is_admin()));

drop policy if exists "Admins can insert literature" on public.literature;
create policy "Admins can insert literature"
on public.literature for insert
to authenticated
with check ((select public.is_admin()));

drop policy if exists "Admins can update literature" on public.literature;
create policy "Admins can update literature"
on public.literature for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Admins can delete literature" on public.literature;
create policy "Admins can delete literature"
on public.literature for delete
to authenticated
using ((select public.is_admin()));

create index if not exists literature_published_created_idx
on public.literature (published, created_at desc);

-- После регистрации владельца назначьте ему роль администратора в SQL Editor:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'YOUR_EMAIL' 
-- on conflict (user_id) do update set role = 'admin';
