-- Reliable unique post views, recorded only when a post enters the viewport.
begin;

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
#variable_conflict use_column
declare viewer uuid := auth.uid();
begin
  if viewer is null then raise exception 'Authentication required'; end if;
  insert into public.post_views(post_id, viewer_id)
  select p.id, viewer from public.posts p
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
revoke all on function public.record_post_views(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;

create or replace function public.get_post_view_counts(target_post_ids uuid[])
returns table(post_id uuid, view_count bigint)
language sql stable security definer set search_path = ''
as $function$
  select p.id, count(v.viewer_id)::bigint
  from public.posts p
  left join public.post_views v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
$function$;
revoke all on function public.get_post_view_counts(uuid[]) from public, anon;
grant execute on function public.get_post_view_counts(uuid[]) to authenticated;

commit;

-- Refresh PostgREST so newly-created RPC signatures are immediately visible.
notify pgrst, 'reload schema';
