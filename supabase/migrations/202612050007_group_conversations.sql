-- Group conversations for The Double.
-- Apply after 202612050006_board_chat_librarians.sql.

begin;

alter table public.conversations
  add column if not exists is_group boolean not null default false,
  add column if not exists group_name text,
  add column if not exists created_by uuid references auth.users(id) on delete set null;

do $role_constraint$
declare c record;
begin
  -- The old pair-only unique constraint cannot represent multiple group chats.
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.conversations'::regclass
      and contype = 'u'
      and (select array_agg(a.attname order by a.attname)
           from unnest(conkey) as k(attnum)
           join pg_attribute a on a.attrelid = conrelid and a.attnum = k.attnum)
          @> array['user_one','user_two']::name[]
  loop
    execute format('alter table public.conversations drop constraint %I', c.conname);
  end loop;
end $role_constraint$;

create unique index if not exists conversations_direct_pair_unique_idx
on public.conversations (least(user_one, user_two), greatest(user_one, user_two))
where is_group = false;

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
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if member_ids is null or cardinality(member_ids) < 3 or cardinality(member_ids) > 30 then
    raise exception 'A group must contain 3 to 30 participants, including you';
  end if;

  select count(distinct member_id)
  into unique_member_count
  from unnest(member_ids) as members(member_id);

  if unique_member_count <> cardinality(member_ids)
     or not (auth.uid() = any(member_ids)) then
    raise exception 'Participant list is invalid';
  end if;

  if exists (
    select 1 from unnest(member_ids) as members(member_id)
    where not exists (select 1 from auth.users u where u.id = members.member_id)
  ) then
    raise exception 'One or more participants do not exist';
  end if;

  select member_id into first_other
  from unnest(member_ids) as members(member_id)
  where member_id <> auth.uid()
  limit 1;

  insert into public.conversations (user_one, user_two, is_group, group_name, created_by)
  values (auth.uid(), first_other, true, nullif(left(trim(coalesce(group_title, '')), 80), ''), auth.uid())
  returning id into new_conversation_id;

  insert into public.conversation_members (conversation_id, user_id)
  select new_conversation_id, member_id
  from unnest(member_ids) as members(member_id);

  return new_conversation_id;
end;
$$;

revoke all on function public.create_group_conversation(uuid[], text) from public, anon;
grant execute on function public.create_group_conversation(uuid[], text) to authenticated;
grant select on public.conversation_members to authenticated;

commit;
