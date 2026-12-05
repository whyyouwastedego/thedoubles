-- Post view metrics and general literature attachments.
-- Apply after 202612050010_community_chat_board_hotfix.sql.

begin;

create table if not exists public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id,user_id)
);
create index if not exists post_views_post_idx on public.post_views(post_id);
alter table public.post_views enable row level security;

drop policy if exists "Public can read post view counts" on public.post_views;
create policy "Public can read post view counts" on public.post_views
  for select to anon, authenticated using (true);

drop policy if exists "Users record their own post views" on public.post_views;
create policy "Users record their own post views" on public.post_views
  for insert to authenticated with check (user_id=auth.uid());

grant select on public.post_views to anon,authenticated;
grant insert on public.post_views to authenticated;

alter table public.literature
  add column if not exists file_path text,
  add column if not exists file_name text,
  add column if not exists file_type text;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('literature-files','literature-files',true,52428800,null)
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Public can read literature files" on storage.objects;
create policy "Public can read literature files" on storage.objects
  for select to public using (bucket_id='literature-files');

drop policy if exists "Catalog editors upload literature files" on storage.objects;
create policy "Catalog editors upload literature files" on storage.objects
  for insert to authenticated with check (
    bucket_id='literature-files'
    and public.is_librarian()
    and (storage.foldername(name))[1]=auth.uid()::text
  );

drop policy if exists "Admins delete literature files" on storage.objects;
create policy "Admins delete literature files" on storage.objects
  for delete to authenticated using (bucket_id='literature-files' and public.is_admin());

notify pgrst,'reload schema';
commit;
