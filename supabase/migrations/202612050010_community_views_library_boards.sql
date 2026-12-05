-- Community improvements: post views, idempotent board creation and broader library files.
-- Apply after 202612050009_community_fixes_reactions.sql.

begin;

-- The RPC is the sole owner-membership creator. ON CONFLICT makes it safe if
-- an older trigger or retry already inserted the owner row.
create or replace function public.create_shared_board(
  board_name text default 'Новая доска'
)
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

-- Remove the reactions feature and its stored rows.
drop table if exists public.message_reactions;

-- One counted view per signed-in user per post.
create table if not exists public.post_views (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_views_post_idx on public.post_views(post_id);
alter table public.post_views enable row level security;

drop policy if exists "Public can read post view counts" on public.post_views;
create policy "Public can read post view counts" on public.post_views
  for select to anon, authenticated using (true);

drop policy if exists "Users record their own post views" on public.post_views;
create policy "Users record their own post views" on public.post_views
  for insert to authenticated with check (user_id = auth.uid());

grant select on public.post_views to anon, authenticated;
grant insert on public.post_views to authenticated;

-- General-purpose literature attachments (PDF remains supported by the old reader).
alter table public.literature
  add column if not exists file_path text,
  add column if not exists file_name text,
  add column if not exists file_type text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('literature-files', 'literature-files', true, 52428800, null)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read literature files" on storage.objects;
create policy "Public can read literature files" on storage.objects
  for select to public using (bucket_id = 'literature-files');

drop policy if exists "Catalog editors upload literature files" on storage.objects;
create policy "Catalog editors upload literature files" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'literature-files'
    and public.is_librarian()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Admins delete literature files" on storage.objects;
create policy "Admins delete literature files" on storage.objects
  for delete to authenticated using (
    bucket_id = 'literature-files' and public.is_admin()
  );

commit;
