-- Harden post view storage for projects where an earlier post_views table
-- already existed with an incomplete schema.
begin;

create table if not exists public.post_views (
  post_id uuid,
  viewer_id uuid,
  viewed_at timestamptz default now()
);

alter table public.post_views
  add column if not exists post_id uuid references public.posts(id) on delete cascade;
alter table public.post_views
  add column if not exists viewer_id uuid references auth.users(id) on delete cascade;
alter table public.post_views
  add column if not exists viewed_at timestamptz not null default now();

-- Remove any legacy duplicates before enforcing one view per user/post.
delete from public.post_views older
using public.post_views newer
where older.post_id = newer.post_id
  and older.viewer_id = newer.viewer_id
  and older.ctid < newer.ctid;

create unique index if not exists post_views_post_viewer_uidx
  on public.post_views(post_id, viewer_id);
create index if not exists post_views_post_idx
  on public.post_views(post_id);

alter table public.post_views enable row level security;
drop policy if exists "Users record their own post views" on public.post_views;
create policy "Users record their own post views" on public.post_views
  for insert to authenticated with check (viewer_id = auth.uid());
revoke all on public.post_views from anon, authenticated;

create or replace function public.record_post_views(target_post_ids uuid[])
returns table(post_id uuid, view_count bigint)
language plpgsql
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    raise exception 'Authentication required';
  end if;

  insert into public.post_views(post_id, viewer_id)
  select p.id, viewer
  from public.posts p
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
    and p.user_id <> viewer
  on conflict (post_id, viewer_id) do nothing;

  return query
  select p.id, count(v.viewer_id)::bigint
  from public.posts p
  left join public.post_views v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
end;
$function$;

create or replace function public.get_post_view_counts(target_post_ids uuid[])
returns table(post_id uuid, view_count bigint)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id, count(v.viewer_id)::bigint
  from public.posts p
  left join public.post_views v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
$function$;

revoke all on function public.record_post_views(uuid[]) from public, anon;
revoke all on function public.get_post_view_counts(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;
grant execute on function public.get_post_view_counts(uuid[]) to authenticated;

commit;
notify pgrst, 'reload schema';
