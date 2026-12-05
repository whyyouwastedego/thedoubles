begin;

-- Chat reactions were removed from the product; remove their storage and policies.
drop table if exists public.message_reactions cascade;

-- Idempotent board creation: tolerate an existing owner-membership row
-- (for example, when an older trigger already inserted it).
create or replace function public.create_shared_board(board_name text default 'Новая доска')
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  new_board_id uuid;
  creator_id uuid := auth.uid();
begin
  if creator_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.boards(name, owner_id)
  values (
    left(coalesce(nullif(trim(board_name), ''), 'Новая доска'), 120),
    creator_id
  )
  returning id into new_board_id;

  insert into public.board_members(board_id, user_id, role)
  values (new_board_id, creator_id, 'owner')
  on conflict (board_id, user_id) do nothing;

  return new_board_id;
end;
$function$;

revoke all on function public.create_shared_board(text) from public, anon;
grant execute on function public.create_shared_board(text) to authenticated;

-- Unique, authenticated post views (one view per user and post).
create table if not exists public.post_views (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists post_views_post_idx on public.post_views(post_id);
alter table public.post_views enable row level security;

drop policy if exists "Users read post views" on public.post_views;
create policy "Users read post views" on public.post_views
  for select to authenticated using (true);

drop policy if exists "Users record own post views" on public.post_views;
create policy "Users record own post views" on public.post_views
  for insert to authenticated with check (user_id = auth.uid());

grant select, insert on public.post_views to authenticated;

create or replace function public.record_post_views(post_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.post_views(post_id, user_id)
  select p.id, viewer_id
  from public.posts p
  where p.id = any(post_ids)
  on conflict (post_id, user_id) do nothing;
end;
$function$;

revoke all on function public.record_post_views(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;

-- Broaden the existing catalog attachment bucket to common ebook/document formats.
update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'application/epub+zip',
  'application/x-mobipocket-ebook',
  'application/vnd.amazon.ebook',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'text/markdown',
  'text/html'
],
file_size_limit = 52428800
where id = 'literature-pdfs';

alter table public.literature
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_type text;

commit;
