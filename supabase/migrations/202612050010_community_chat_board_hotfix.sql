-- Community hotfix: remove chat reactions and repair group/board RPCs.
-- Apply after migrations 001-009 (or after the latest migration already applied).

begin;

-- Remove the obsolete chat-reaction feature completely.
drop table if exists public.message_reactions cascade;

-- Group chats must not be constrained by the old one-row-per-user-pair rule.
alter table public.conversations
  add column if not exists is_group boolean not null default false,
  add column if not exists group_name text,
  add column if not exists created_by uuid references auth.users(id) on delete set null;

alter table public.conversations drop constraint if exists conversations_pair_unique;
drop index if exists public.conversations_pair_unique;
drop index if exists public.conversations_direct_pair_unique_idx;

do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.conversations'::regclass
      and contype = 'u'
      and (
        select array_agg(a.attname)
        from unnest(conkey) as k(attnum)
        join pg_attribute a on a.attrelid = 'public.conversations'::regclass and a.attnum = k.attnum
      ) @> array['user_one','user_two']::name[]
  loop
    execute format('alter table public.conversations drop constraint %I', c.conname);
  end loop;
end $$;

create unique index conversations_direct_pair_unique_idx
  on public.conversations (least(user_one, user_two), greatest(user_one, user_two))
  where is_group = false;

-- Keep direct conversations unique without blocking multiple groups.
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

insert into public.conversation_members (conversation_id, user_id)
select c.id, member_id
from public.conversations c
cross join lateral (values (c.user_one), (c.user_two)) as members(member_id)
where member_id is not null
on conflict (conversation_id, user_id) do nothing;

alter table public.conversation_members enable row level security;
drop policy if exists "Conversation members read group membership" on public.conversation_members;
create policy "Conversation members read group membership"
  on public.conversation_members for select to authenticated
  using (user_id = auth.uid());

create or replace function public.create_group_conversation(
  member_ids uuid[],
  group_title text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_conversation_id uuid;
  first_other uuid;
  unique_member_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if member_ids is null or cardinality(member_ids) < 3 or cardinality(member_ids) > 30 then
    raise exception 'A group must contain 3 to 30 participants, including you';
  end if;
  select count(distinct member_id) into unique_member_count
  from unnest(member_ids) as members(member_id);
  if unique_member_count <> cardinality(member_ids) or not (auth.uid() = any(member_ids)) then
    raise exception 'Participant list is invalid';
  end if;
  if exists (
    select 1 from unnest(member_ids) as members(member_id)
    where not exists (select 1 from auth.users u where u.id = members.member_id)
  ) then raise exception 'One or more participants do not exist'; end if;
  select member_id into first_other
  from unnest(member_ids) as members(member_id)
  where member_id <> auth.uid()
  order by member_id
  limit 1;
  insert into public.conversations (user_one, user_two, is_group, group_name, created_by)
  values (auth.uid(), first_other, true, nullif(left(trim(coalesce(group_title, '')), 80), ''), auth.uid())
  returning id into new_conversation_id;
  insert into public.conversation_members (conversation_id, user_id)
  select new_conversation_id, member_id from unnest(member_ids) as members(member_id);
  return new_conversation_id;
end;
$$;

revoke all on function public.create_group_conversation(uuid[], text) from public, anon;
grant execute on function public.create_group_conversation(uuid[], text) to authenticated;
grant select on public.conversation_members to authenticated;

drop policy if exists "Group members read conversations" on public.conversations;
create policy "Group members read conversations"
  on public.conversations for select to authenticated
  using (exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversations.id and cm.user_id = auth.uid()
  ));

drop policy if exists "Group members read messages" on public.messages;
create policy "Group members read messages"
  on public.messages for select to authenticated
  using (exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
  ));

drop policy if exists "Group members send messages" on public.messages;
create policy "Group members send messages"
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
    )
  );

-- Recreate the board owner helper and RPC explicitly so PostgREST can discover them.
alter table public.boards enable row level security;
alter table public.board_members enable row level security;

create or replace function public.is_board_owner(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.boards b
    where b.id = p_board_id and b.owner_id = auth.uid()
  );
$$;
revoke all on function public.is_board_owner(uuid) from public, anon;
grant execute on function public.is_board_owner(uuid) to authenticated;

drop policy if exists "Users create own boards" on public.boards;
create policy "Users create own boards" on public.boards
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "Owners add themselves as board member" on public.board_members;
create policy "Owners add themselves as board member" on public.board_members
  for insert to authenticated with check (user_id = auth.uid() and public.is_board_owner(board_id));

grant insert on public.boards to authenticated;
grant insert, select on public.board_members to authenticated;

create or replace function public.create_shared_board(board_name text default 'Новая доска')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_board_id uuid;
  creator_id uuid := auth.uid();
begin
  if creator_id is null then raise exception 'Authentication required'; end if;
  insert into public.boards(name, owner_id)
  values (left(coalesce(nullif(trim(board_name), ''), 'Новая доска'), 120), creator_id)
  returning id into new_board_id;
  insert into public.board_members(board_id, user_id, role)
  values (new_board_id, creator_id, 'owner')
  on conflict (board_id, user_id) do nothing;
  return new_board_id;
end;
$$;
revoke all on function public.create_shared_board(text) from public, anon;
grant execute on function public.create_shared_board(text) to authenticated;

-- Tell PostgREST to refresh its RPC schema cache immediately.
notify pgrst, 'reload schema';

commit;
