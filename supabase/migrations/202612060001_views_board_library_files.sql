-- Idempotent shared-board creation, unique post views and multi-format library attachments.
begin;

-- The RPC owns board creation and membership creation atomically. Avoid a duplicate
-- board_members primary-key insert if an owner membership already exists.
create or replace function public.create_shared_board(board_name text default 'Новая доска')
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare new_board_id uuid; creator_id uuid := auth.uid();
begin
  if creator_id is null then raise exception 'Authentication required'; end if;
  insert into public.boards(name, owner_id)
  values (left(coalesce(nullif(trim(board_name), ''), 'Новая доска'), 120), creator_id)
  returning id into new_board_id;
  insert into public.board_members(board_id, user_id, role)
  values (new_board_id, creator_id, 'owner')
  on conflict (board_id, user_id) do nothing;
  return new_board_id;
end;
$function$;
revoke all on function public.create_shared_board(text) from public, anon;
grant execute on function public.create_shared_board(text) to authenticated;

-- Count one view per signed-in user per post.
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
declare viewer uuid := auth.uid();
begin
  if viewer is null then raise exception 'Authentication required'; end if;
  insert into public.post_views(post_id, viewer_id)
  select p.id, viewer from public.posts p
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  on conflict (post_id, viewer_id) do nothing;
  return query
  select p.id, count(v.viewer_id)::bigint
  from public.posts p left join public.post_views v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
end;
$function$;
revoke all on function public.record_post_views(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;

-- Keep the existing PDF reader; add a generic attachment slot for EPUB, text,
-- office documents and presentations. Non-PDF files are downloadable attachments.
alter table public.literature add column if not exists file_path text;
alter table public.literature add column if not exists file_name text;
alter table public.literature add column if not exists file_type text;
alter table public.literature add column if not exists file_size bigint;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('literature-files', 'literature-files', true, 104857600, array[
  'application/epub+zip','text/plain','text/markdown','application/rtf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword','application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/pdf'
])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read literature files" on storage.objects;
create policy "Public can read literature files" on storage.objects
  for select to public using (bucket_id = 'literature-files');
drop policy if exists "Catalog editors upload literature files" on storage.objects;
create policy "Catalog editors upload literature files" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'literature-files' and public.is_librarian()
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "Admins delete literature files" on storage.objects;
create policy "Admins delete literature files" on storage.objects
  for delete to authenticated using (bucket_id = 'literature-files' and public.is_admin());

commit;
