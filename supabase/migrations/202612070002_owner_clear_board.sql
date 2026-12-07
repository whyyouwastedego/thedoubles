-- Allow only the owner of a collaborative board to clear every item.
-- The SECURITY DEFINER function performs the owner check itself, so UI checks
-- are not the security boundary.
create or replace function public.clear_board_items(p_board_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.boards b
    where b.id = p_board_id
      and b.owner_id = auth.uid()
  ) then
    raise exception 'Only the board owner can clear this board'
      using errcode = '42501';
  end if;

  delete from public.board_items
  where board_id = p_board_id;
end;
$$;

revoke all on function public.clear_board_items(uuid) from public, anon;
grant execute on function public.clear_board_items(uuid) to authenticated;
