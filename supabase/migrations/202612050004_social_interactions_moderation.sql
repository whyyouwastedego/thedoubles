-- Social interactions, post sharing, reports and user feedback.
-- Apply after 202612050003_profile_social_admin_security.sql.

alter table public.posts
  add column if not exists shared_post_id uuid references public.posts(id) on delete set null;

create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_post_id_idx on public.post_likes(post_id);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_created_idx on public.post_comments(post_id, created_at);

create table if not exists public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 3 and 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);
create index if not exists post_reports_status_created_idx on public.post_reports(status, created_at desc);

create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('complaint','suggestion','idea','other')),
  subject text not null check (char_length(trim(subject)) between 3 and 160),
  message text not null check (char_length(trim(message)) between 3 and 4000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists user_feedback_status_created_idx on public.user_feedback(status, created_at desc);

alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reports enable row level security;
alter table public.user_feedback enable row level security;

drop policy if exists "Likes are publicly readable" on public.post_likes;
create policy "Likes are publicly readable" on public.post_likes for select to anon, authenticated using (true);
drop policy if exists "Users manage own likes" on public.post_likes;
create policy "Users manage own likes" on public.post_likes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Comments are publicly readable" on public.post_comments;
create policy "Comments are publicly readable" on public.post_comments for select to anon, authenticated using (true);
drop policy if exists "Authenticated users add own comments" on public.post_comments;
create policy "Authenticated users add own comments" on public.post_comments for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "Users delete own comments or admins delete any" on public.post_comments;
create policy "Users delete own comments or admins delete any" on public.post_comments for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Users read own reports and admins read all" on public.post_reports;
create policy "Users read own reports and admins read all" on public.post_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists "Users submit own reports" on public.post_reports;
create policy "Users submit own reports" on public.post_reports for insert to authenticated
  with check (reporter_id = auth.uid());
drop policy if exists "Admins update reports" on public.post_reports;
create policy "Admins update reports" on public.post_reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Users read own feedback and admins read all" on public.user_feedback;
create policy "Users read own feedback and admins read all" on public.user_feedback for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "Users submit own feedback" on public.user_feedback;
create policy "Users submit own feedback" on public.user_feedback for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "Admins update feedback" on public.user_feedback;
create policy "Admins update feedback" on public.user_feedback for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.post_likes, public.post_comments to anon;
grant select, insert, delete on public.post_likes to authenticated;
grant select, insert, delete on public.post_comments to authenticated;
grant select, insert, update on public.post_reports, public.user_feedback to authenticated;
