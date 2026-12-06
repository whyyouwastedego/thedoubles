-- Fix PL/pgSQL output-column ambiguity in record_post_views.
-- Apply this migration even if 202612060005/006 were already run.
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

revoke all on function public.record_post_views(uuid[]) from public, anon;
grant execute on function public.record_post_views(uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;
