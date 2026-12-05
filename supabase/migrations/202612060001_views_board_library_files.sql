-- Repair shared-board owner membership, add unique post views and broaden library uploads.
begin;

-- Replace the RPC without changing its public argument name.
create or replace function public.create_shared_board(board_name text default 'Новая доска')
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  new_board_id uuid;
  creator_id uuid := auth.uid();
begin
  if creator_id is null then raise exception 'Authentication required'; end if;

  insert into public.boards(name, owner_id)
  values (left(coalesce(nullif(trim(board_name), ''), 'Новая доска'), 120), creator_id)
  returning id into new_board_id;

  -- Some older clients/policies may already have inserted this membership.
  -- Ignore any existing unique membership instead of aborting board creation.
  insert into public.board_members(board_id, user_id, role)
  values (new_board_id, creator_id, 'owner')
  on conflict do nothing;

  return new_board_id;
end;
$function$;
revoke all on function public.create_shared_board(text) from public, anon;
grant execute on function public.create_shared_board(text) to authenticated;

-- A signed-in user contributes at most one view to each post.
create table if not exists public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id, viewer_id)
);
create index if not exists post_views_post_idx on public.post_views(post_id);
alter table public.post_views enable row level security;
drop policy if exists "Users record their own post views" on public.post_views;
create policy "Users record their own post views" on public.post_views
  for insert to authenticated with check (viewer_id = auth.uid());
revoke all on public.post_views from anon, authenticated;

create or replace function public.record_post_views(target_post_ids uuid[])
returns table(post_id uuid, view_count bigint)
language plpgsql security definer set search_path = ''
as $function$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then raise exception 'Authentication required'; end if;

  insert into public.post_views(post_id, viewer_id)
  select p.id, viewer
  from public.posts p
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  on conflict (post_id, viewer_id) do nothing;

  return query
  select p.id, count(v.viewer_id)::bigint
  from public.posts p
  left join public.post_views v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
end;
$function$;
revoke all on function public.record_post_views(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;

-- Preserve the existing literature-pdfs bucket and the PDF reader.
alter table public.literature add column if not exists attachment_path text;
alter table public.literature add column if not exists attachment_name text;
alter table public.literature add column if not exists attachment_type text;

update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'application/pdf',
      'application/epub+zip',
      'application/x-mobipocket-ebook',
      'application/vnd.amazon.ebook',
      'application/vnd.amazon.mobi8-ebook',
      'application/octet-stream',
      'application/x-fictionbook+xml',
      'image/vnd.djvu',
      'application/vnd.comicbook+zip',
      'application/vnd.comicbook-rar',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.oasis.opendocument.text',
      'application/rtf',
      'text/rtf',
      'text/plain',
      'text/markdown',
      'text/html'
    ]
where id = 'literature-pdfs';

commit;
