-- Repair the chat reaction allow-list and make legacy owner boards visible again.
-- Apply after 202612070002_owner_clear_board.sql.

begin;

-- Keep the database allow-list in sync with the reaction picker in app/chats/page.tsx.
alter table public.message_reactions
  drop constraint if exists message_reactions_emoji_check;

alter table public.message_reactions
  add constraint message_reactions_emoji_check
  check (emoji in (
    '❤️','👍','👎','😂','🔥','😮','😢','🎉',
    '🙏','🥰','👏','🤔','😭','💯','👀'
  ));

-- Older boards may predate the atomic create_shared_board() RPC and have no
-- board_members row for their owner. The canvas and image policies use membership,
-- so restore the owner's membership without changing existing collaborators.
insert into public.board_members (board_id, user_id, role)
select b.id, b.owner_id, 'owner'
from public.boards b
where not exists (
  select 1
  from public.board_members m
  where m.board_id = b.id and m.user_id = b.owner_id
)
on conflict do nothing;

-- Owners can always discover their own boards, even if a legacy membership row
-- was missing before the repair above.
alter table public.boards enable row level security;
drop policy if exists "Board owners read their boards" on public.boards;
create policy "Board owners read their boards"
  on public.boards
  for select to authenticated
  using (owner_id = auth.uid());

grant select on public.boards, public.board_members to authenticated;

commit;
