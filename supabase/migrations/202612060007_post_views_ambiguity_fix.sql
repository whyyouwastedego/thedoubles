-- Fix PL/pgSQL ambiguity between RETURNS TABLE output variables and
-- the post_views columns. A target-less ON CONFLICT still ignores duplicate
-- (post_id, viewer_id) rows because the table has a unique key/index.
begin;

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

  insert into public.post_views as pv (post_id, viewer_id)
  select p.id, viewer
  from public.posts as p
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
    and p.user_id <> viewer
  on conflict do nothing;

  return query
  select p.id as post_id, count(v.viewer_id)::bigint as view_count
  from public.posts as p
  left join public.post_views as v on v.post_id = p.id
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
  select p.id as post_id, count(v.viewer_id)::bigint as view_count
  from public.posts as p
  left join public.post_views as v on v.post_id = p.id
  where p.id = any(coalesce(target_post_ids, array[]::uuid[]))
  group by p.id;
$function$;

revoke all on function public.record_post_views(uuid[]) from public, anon;
revoke all on function public.get_post_view_counts(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;
grant execute on function public.get_post_view_counts(uuid[]) to authenticated;

commit;
notify pgrst, 'reload schema';
