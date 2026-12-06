-- Messenger features: reactions, read receipts, pins, message editing/deletion,
-- in-app notifications, and user blocking.
-- Apply after 202612060003_social_graph_messaging_privacy.sql.

begin;

-- Blocks are directional records, but take effect in both directions for direct chats.
create table if not exists public.chat_user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint chat_user_blocks_no_self check (blocker_id <> blocked_id)
);
create index if not exists chat_user_blocks_blocked_idx
  on public.chat_user_blocks(blocked_id, created_at desc);
alter table public.chat_user_blocks enable row level security;
drop policy if exists "Users read blocks involving them" on public.chat_user_blocks;
create policy "Users read blocks involving them" on public.chat_user_blocks
  for select to authenticated using (blocker_id = auth.uid() or blocked_id = auth.uid());
drop policy if exists "Users create their own blocks" on public.chat_user_blocks;
create policy "Users create their own blocks" on public.chat_user_blocks
  for insert to authenticated with check (blocker_id = auth.uid() and blocker_id <> blocked_id);
drop policy if exists "Users remove their own blocks" on public.chat_user_blocks;
create policy "Users remove their own blocks" on public.chat_user_blocks
  for delete to authenticated using (blocker_id = auth.uid());
grant select, insert, delete on public.chat_user_blocks to authenticated;

create or replace function public.are_chat_users_blocked(p_user_a uuid, p_user_b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_user_blocks b
    where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
       or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
  );
$$;
revoke all on function public.are_chat_users_blocked(uuid,uuid) from public, anon;
grant execute on function public.are_chat_users_blocked(uuid,uuid) to authenticated;

create or replace function public.block_chat_user(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_user_id is null or p_user_id = auth.uid()
     or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'Invalid user';
  end if;

  insert into public.chat_user_blocks(blocker_id, blocked_id)
  values (auth.uid(), p_user_id)
  on conflict (blocker_id, blocked_id) do nothing;

  -- Blocking ends any existing friendship, pending request, and either-direction follow.
  delete from public.friend_requests
  where (sender_id = auth.uid() and receiver_id = p_user_id)
     or (sender_id = p_user_id and receiver_id = auth.uid());
  delete from public.user_follows
  where (follower_id = auth.uid() and following_id = p_user_id)
     or (follower_id = p_user_id and following_id = auth.uid());
end;
$$;
revoke all on function public.block_chat_user(uuid) from public, anon;
grant execute on function public.block_chat_user(uuid) to authenticated;

create or replace function public.unblock_chat_user(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare affected integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  delete from public.chat_user_blocks
  where blocker_id = auth.uid() and blocked_id = p_user_id;
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;
revoke all on function public.unblock_chat_user(uuid) from public, anon;
grant execute on function public.unblock_chat_user(uuid) to authenticated;

-- Apply block checks to the existing friend-only messaging gate as well.
create or replace function public.can_message_user(p_receiver_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null
    and auth.uid() <> p_receiver_id
    and not public.are_chat_users_blocked(auth.uid(), p_receiver_id)
    and (not p.messages_friends_only or public.are_friends(auth.uid(), p_receiver_id)),
    false
  )
  from public.profiles p
  where p.user_id = p_receiver_id;
$$;
revoke all on function public.can_message_user(uuid) from public, anon;
grant execute on function public.can_message_user(uuid) to authenticated;

-- The follow table is also protected so a blocked user cannot recreate a follow.
drop policy if exists "Blocked users cannot follow each other" on public.user_follows;
create policy "Blocked users cannot follow each other" on public.user_follows
  as restrictive for insert to authenticated with check (
    not public.are_chat_users_blocked(follower_id, following_id)
  );

create or replace function public.can_access_chat_conversation(p_conversation_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id
      and auth.uid() is not null
      and (
        (
          coalesce(c.is_group, false) = true
          and exists (
            select 1 from public.conversation_members cm
            where cm.conversation_id = c.id and cm.user_id = auth.uid()
          )
        )
        or
        (
          coalesce(c.is_group, false) = false
          and (c.user_one = auth.uid() or c.user_two = auth.uid())
        )
      )
  );
$$;
revoke all on function public.can_access_chat_conversation(uuid) from public, anon;
grant execute on function public.can_access_chat_conversation(uuid) to authenticated;

-- Pinned conversations are private to each participant.
create table if not exists public.chat_conversation_pins (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.chat_conversation_pins enable row level security;
drop policy if exists "Users read own chat pins" on public.chat_conversation_pins;
create policy "Users read own chat pins" on public.chat_conversation_pins
  for select to authenticated using (
    user_id = auth.uid() and public.can_access_chat_conversation(conversation_id)
  );
drop policy if exists "Users pin accessible chats" on public.chat_conversation_pins;
create policy "Users pin accessible chats" on public.chat_conversation_pins
  for insert to authenticated with check (
    user_id = auth.uid() and public.can_access_chat_conversation(conversation_id)
  );
drop policy if exists "Users unpin own chats" on public.chat_conversation_pins;
create policy "Users unpin own chats" on public.chat_conversation_pins
  for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.chat_conversation_pins to authenticated;

-- One read cursor per participant and conversation; useful for both direct and group chats.
create table if not exists public.chat_conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.chat_conversation_reads enable row level security;
drop policy if exists "Participants read chat cursors" on public.chat_conversation_reads;
create policy "Participants read chat cursors" on public.chat_conversation_reads
  for select to authenticated using (public.can_access_chat_conversation(conversation_id));
drop policy if exists "Users create their own read cursor" on public.chat_conversation_reads;
create policy "Users create their own read cursor" on public.chat_conversation_reads
  for insert to authenticated with check (
    user_id = auth.uid() and public.can_access_chat_conversation(conversation_id)
  );
drop policy if exists "Users update their own read cursor" on public.chat_conversation_reads;
create policy "Users update their own read cursor" on public.chat_conversation_reads
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_access_chat_conversation(conversation_id));
grant select, insert, update on public.chat_conversation_reads to authenticated;

-- Soft deletion preserves conversation continuity; edits are allowed for 15 minutes.
alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

create or replace function public.edit_chat_message(p_message_id uuid, p_body text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.messages%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into m from public.messages where id = p_message_id for update;
  if not found or m.sender_id <> auth.uid() then raise exception 'Message not found'; end if;
  if m.deleted_at is not null then raise exception 'Deleted messages cannot be edited'; end if;
  if m.created_at < now() - interval '15 minutes' then raise exception 'The edit window has expired'; end if;
  if m.body like '[[BOARD_INVITE:%' then raise exception 'Board invitations cannot be edited'; end if;
  if p_body is null or char_length(trim(p_body)) not between 1 and 5000 then
    raise exception 'Message must contain 1 to 5000 characters';
  end if;
  if not public.can_access_chat_conversation(m.conversation_id) then
    raise exception 'Conversation access denied';
  end if;
  update public.messages set body = trim(p_body), edited_at = now()
  where id = p_message_id;
end;
$$;
revoke all on function public.edit_chat_message(uuid,text) from public, anon;
grant execute on function public.edit_chat_message(uuid,text) to authenticated;

create or replace function public.delete_chat_message(p_message_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.messages%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into m from public.messages where id = p_message_id for update;
  if not found or m.sender_id <> auth.uid() then raise exception 'Message not found'; end if;
  if m.deleted_at is not null then return; end if;
  if not public.can_access_chat_conversation(m.conversation_id) then
    raise exception 'Conversation access denied';
  end if;
  update public.messages
  set body = 'Сообщение удалено',
      attachment_path = null,
      attachment_name = null,
      attachment_type = null,
      deleted_at = now(),
      edited_at = null
  where id = p_message_id;
end;
$$;
revoke all on function public.delete_chat_message(uuid) from public, anon;
grant execute on function public.delete_chat_message(uuid) to authenticated;

-- Prevent sending friend requests across an active block, including calls through SECURITY DEFINER RPCs.
create or replace function public.request_friend(p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare reverse_request public.friend_requests%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'Invalid friend'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'User not found'; end if;
  if public.are_chat_users_blocked(auth.uid(), p_user_id) then
    raise exception 'Friend requests are unavailable for this user';
  end if;
  if public.are_friends(auth.uid(), p_user_id) then return 'already_friends'; end if;
  select * into reverse_request from public.friend_requests
  where sender_id = p_user_id and receiver_id = auth.uid() and status = 'pending'
  for update;
  if found then
    update public.friend_requests set status = 'accepted', updated_at = now()
    where id = reverse_request.id;
    return 'accepted';
  end if;
  if exists (
    select 1 from public.friend_requests
    where sender_id = auth.uid() and receiver_id = p_user_id and status = 'pending'
  ) then return 'pending'; end if;
  insert into public.friend_requests(sender_id, receiver_id)
  values (auth.uid(), p_user_id);
  return 'requested';
end;
$$;
revoke all on function public.request_friend(uuid) from public, anon;
grant execute on function public.request_friend(uuid) to authenticated;

-- Ensure the reactions table exists even when the older community migration
-- (202612050009_community_fixes_reactions.sql) was not applied separately.
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','👎','😂','🔥','😮','😢','🎉')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);
create index if not exists message_reactions_message_idx
  on public.message_reactions(message_id);

-- Reaction policies must work for new direct chats as well as group chats.
alter table public.message_reactions enable row level security;
drop policy if exists "Conversation members read message reactions" on public.message_reactions;
drop policy if exists "Members add own message reactions" on public.message_reactions;
drop policy if exists "Users remove own message reactions" on public.message_reactions;
drop policy if exists "Chat participants read reactions" on public.message_reactions;
create policy "Chat participants read reactions" on public.message_reactions
  for select to authenticated using (
    public.can_access_chat_conversation(conversation_id)
  );
create policy "Chat participants add reactions" on public.message_reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.can_access_chat_conversation(conversation_id)
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.conversation_id = message_reactions.conversation_id
        and m.deleted_at is null
    )
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (
          coalesce(c.is_group, false) = true
          or not public.are_chat_users_blocked(c.user_one, c.user_two)
        )
    )
  );
create policy "Users remove own reactions" on public.message_reactions
  for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.message_reactions to authenticated;

-- The restrictive policies supplement existing membership/privacy policies:
-- direct conversations remain readable, but either participant can stop new messages.
drop policy if exists "Direct messages respect user blocks" on public.messages;
create policy "Direct messages respect user blocks" on public.messages
  as restrictive for insert to authenticated with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          coalesce(c.is_group, false) = true
          or not public.are_chat_users_blocked(c.user_one, c.user_two)
        )
    )
  );
drop policy if exists "Direct conversations respect user blocks" on public.conversations;
create policy "Direct conversations respect user blocks" on public.conversations
  as restrictive for insert to authenticated with check (
    coalesce(is_group, false) = true
    or not public.are_chat_users_blocked(user_one, user_two)
  );

-- Private in-app notifications. Triggers create notifications; clients can only read
-- their own notifications and mark them as read.
create table if not exists public.chat_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('message','friend_request')),
  title text not null,
  body text,
  conversation_id uuid references public.conversations(id) on delete cascade,
  message_id uuid references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists chat_notifications_recipient_unread_idx
  on public.chat_notifications(recipient_id, created_at desc) where read_at is null;
alter table public.chat_notifications enable row level security;
drop policy if exists "Users read their own chat notifications" on public.chat_notifications;
create policy "Users read their own chat notifications" on public.chat_notifications
  for select to authenticated using (recipient_id = auth.uid());
grant select on public.chat_notifications to authenticated;

create or replace function public.mark_chat_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_notifications set read_at = coalesce(read_at, now())
  where id = p_notification_id and recipient_id = auth.uid();
end;
$$;
revoke all on function public.mark_chat_notification_read(uuid) from public, anon;
grant execute on function public.mark_chat_notification_read(uuid) to authenticated;

create or replace function public.notify_chat_message()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  c public.conversations%rowtype;
  recipient uuid;
begin
  select * into c from public.conversations where id = new.conversation_id;
  if not found then return new; end if;

  if coalesce(c.is_group, false) then
    insert into public.chat_notifications
      (recipient_id, actor_id, event_type, title, body, conversation_id, message_id)
    select cm.user_id, new.sender_id, 'message',
      coalesce(nullif(c.group_name, ''), 'Новое сообщение в группе'),
      left(coalesce(nullif(new.body, ''), 'Новое вложение'), 160),
      new.conversation_id, new.id
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
      and cm.user_id <> new.sender_id;
  else
    recipient := case when c.user_one = new.sender_id then c.user_two else c.user_one end;
    if recipient is not null
       and not public.are_chat_users_blocked(c.user_one, c.user_two) then
      insert into public.chat_notifications
        (recipient_id, actor_id, event_type, title, body, conversation_id, message_id)
      values (recipient, new.sender_id, 'message', 'Новое сообщение',
        left(coalesce(nullif(new.body, ''), 'Новое вложение'), 160),
        new.conversation_id, new.id);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists chat_message_notification_trigger on public.messages;
create trigger chat_message_notification_trigger
  after insert on public.messages
  for each row execute function public.notify_chat_message();

create or replace function public.notify_friend_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'pending' then
    insert into public.chat_notifications
      (recipient_id, actor_id, event_type, title, body)
    values (new.receiver_id, new.sender_id, 'friend_request',
      'Новая заявка в друзья', 'Кто-то хочет добавить вас в друзья');
  end if;
  return new;
end;
$$;
drop trigger if exists friend_request_notification_trigger on public.friend_requests;
create trigger friend_request_notification_trigger
  after insert on public.friend_requests
  for each row execute function public.notify_friend_request();

commit;
