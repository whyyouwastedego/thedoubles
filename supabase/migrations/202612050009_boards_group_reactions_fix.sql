-- Repair legacy conversation uniqueness, enable owner-created boards, and add Telegram-style message reactions.
-- Apply after 202612050008_literature_pdf_reader.sql.

begin;

-- Older installs may still have the pair-only constraint even if the original
-- group migration ran before the constraint was correctly identified.
alter table public.conversations drop constraint if exists conversations_pair_unique;
drop index if exists public.conversations_pair_unique;
create unique index if not exists conversations_direct_pair_unique_idx
  on public.conversations (least(user_one, user_two), greatest(user_one, user_two))
  where coalesce(is_group, false) = false;

-- A board creator may create the board; only its owner can add initial members.
drop policy if exists "Owners create boards" on public.boards;
create policy "Owners create boards" on public.boards
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "Board members read boards" on public.boards;
create policy "Board members read boards" on public.boards
  for select to authenticated using (
    owner_id = auth.uid() or exists (
      select 1 from public.board_members m
      where m.board_id = boards.id and m.user_id = auth.uid()
    )
  );

drop policy if exists "Owners add board members" on public.board_members;
create policy "Owners add board members" on public.board_members
  for insert to authenticated with check (
    user_id = auth.uid() and exists (
      select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()
    )
    or exists (
      select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()
    )
  );

grant select, insert on public.boards to authenticated;
grant select, insert on public.board_members to authenticated;

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','😮','😢','🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_message_idx on public.message_reactions(message_id);
alter table public.message_reactions enable row level security;

drop policy if exists "Conversation members read message reactions" on public.message_reactions;
create policy "Conversation members read message reactions" on public.message_reactions
  for select to authenticated using (
    exists (
      select 1 from public.messages msg
      join public.conversation_members cm on cm.conversation_id = msg.conversation_id
      where msg.id = message_reactions.message_id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "Users manage own message reactions" on public.message_reactions;
create policy "Users manage own message reactions" on public.message_reactions
  for all to authenticated using (user_id = auth.uid() and exists (
    select 1 from public.messages msg
    join public.conversation_members cm on cm.conversation_id = msg.conversation_id
    where msg.id = message_reactions.message_id and cm.user_id = auth.uid()
  )) with check (user_id = auth.uid() and exists (
    select 1 from public.messages msg
    join public.conversation_members cm on cm.conversation_id = msg.conversation_id
    where msg.id = message_reactions.message_id and cm.user_id = auth.uid()
  ));
grant select, insert, delete on public.message_reactions to authenticated;

commit;
