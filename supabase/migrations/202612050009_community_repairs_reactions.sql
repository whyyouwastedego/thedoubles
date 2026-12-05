-- Repair legacy group-chat uniqueness, board creation RLS, message reactions and admin verification controls.
-- Apply after 202612050008_literature_pdf_reader.sql.

begin;

-- Older installations may still have the original pair constraint/index.
alter table public.conversations drop constraint if exists conversations_pair_unique;
drop index if exists public.conversations_pair_unique;
drop index if exists public.conversations_pair_unique_idx;
drop index if exists public.conversations_direct_pair_unique_idx;
create unique index conversations_direct_pair_unique_idx
  on public.conversations (least(user_one, user_two), greatest(user_one, user_two))
  where coalesce(is_group, false) = false;

-- Authenticated users may create a board only for themselves.
drop policy if exists "Users create own boards" on public.boards;
create policy "Users create own boards" on public.boards
  for insert to authenticated with check (owner_id = auth.uid());

-- Ensure the creator is immediately a board member; board pages enumerate membership.
create or replace function public.add_board_owner_membership()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.board_members(board_id,user_id,role)
  values(new.id,new.owner_id,'owner')
  on conflict(board_id,user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists boards_add_owner_membership on public.boards;
create trigger boards_add_owner_membership after insert on public.boards
for each row execute function public.add_board_owner_membership();

-- Message reactions: one reaction of each emoji per user and message.
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','😮','😢','🔥')),
  created_at timestamptz not null default now(),
  unique(message_id,user_id,emoji)
);
create index if not exists message_reactions_message_idx on public.message_reactions(message_id);
alter table public.message_reactions enable row level security;

drop policy if exists "Conversation members read message reactions" on public.message_reactions;
create policy "Conversation members read message reactions" on public.message_reactions
for select to authenticated using (
  exists (
    select 1 from public.messages msg
    join public.conversations conv on conv.id=msg.conversation_id
    where msg.id=message_reactions.message_id
      and (
        conv.user_one=auth.uid() or conv.user_two=auth.uid()
        or exists(select 1 from public.conversation_members cm where cm.conversation_id=conv.id and cm.user_id=auth.uid())
      )
  )
);

drop policy if exists "Conversation members add own message reactions" on public.message_reactions;
create policy "Conversation members add own message reactions" on public.message_reactions
for insert to authenticated with check (
  user_id=auth.uid() and exists (
    select 1 from public.messages msg
    join public.conversations conv on conv.id=msg.conversation_id
    where msg.id=message_reactions.message_id
      and (
        conv.user_one=auth.uid() or conv.user_two=auth.uid()
        or exists(select 1 from public.conversation_members cm where cm.conversation_id=conv.id and cm.user_id=auth.uid())
      )
  )
);

drop policy if exists "Users remove own message reactions" on public.message_reactions;
create policy "Users remove own message reactions" on public.message_reactions
for delete to authenticated using (user_id=auth.uid());
grant select,insert,delete on public.message_reactions to authenticated;

-- Administrators can revoke verification without editing profile rows from the client.
create or replace function public.admin_set_profile_verified(target_user_id uuid, verified boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  update public.profiles set is_verified=verified where user_id=target_user_id;
  if not found then raise exception 'Profile not found'; end if;
end;
$$;
revoke all on function public.admin_set_profile_verified(uuid,boolean) from public,anon;
grant execute on function public.admin_set_profile_verified(uuid,boolean) to authenticated;

commit;
