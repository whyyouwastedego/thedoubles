-- Social graph and enforceable friends-only direct messaging.
begin;

alter table public.profiles
  add column if not exists messages_friends_only boolean not null default false;

create table if not exists public.user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint user_follows_no_self check (follower_id <> following_id)
);
create index if not exists user_follows_following_idx
  on public.user_follows(following_id, created_at desc);

alter table public.user_follows enable row level security;
drop policy if exists "Users can read their own follow relationships" on public.user_follows;
create policy "Users can read their own follow relationships"
  on public.user_follows for select to authenticated
  using (follower_id = auth.uid() or following_id = auth.uid());
drop policy if exists "Users can follow others" on public.user_follows;
create policy "Users can follow others"
  on public.user_follows for insert to authenticated
  with check (follower_id = auth.uid() and follower_id <> following_id);
drop policy if exists "Users can unfollow others" on public.user_follows;
create policy "Users can unfollow others"
  on public.user_follows for delete to authenticated
  using (follower_id = auth.uid());
grant select, insert, delete on public.user_follows to authenticated;

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friend_requests_no_self check (sender_id <> receiver_id)
);
create unique index if not exists friend_requests_one_pending_direction_idx
  on public.friend_requests(sender_id, receiver_id) where status = 'pending';
create index if not exists friend_requests_receiver_idx
  on public.friend_requests(receiver_id, created_at desc);
alter table public.friend_requests enable row level security;
drop policy if exists "Users can read their own friend requests" on public.friend_requests;
create policy "Users can read their own friend requests"
  on public.friend_requests for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());
grant select on public.friend_requests to authenticated;

create or replace function public.are_friends(p_user_one uuid, p_user_two uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.friend_requests r
    where r.status = 'accepted'
      and (
        (r.sender_id = p_user_one and r.receiver_id = p_user_two)
        or (r.sender_id = p_user_two and r.receiver_id = p_user_one)
      )
  );
$$;
revoke all on function public.are_friends(uuid,uuid) from public, anon;
grant execute on function public.are_friends(uuid,uuid) to authenticated;

create or replace function public.can_message_user(p_receiver_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    not p.messages_friends_only or public.are_friends(auth.uid(), p_receiver_id),
    false
  )
  from public.profiles p
  where p.user_id = p_receiver_id
    and auth.uid() is not null
    and auth.uid() <> p_receiver_id;
$$;
revoke all on function public.can_message_user(uuid) from public, anon;
grant execute on function public.can_message_user(uuid) to authenticated;

create or replace function public.request_friend(p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  reverse_request public.friend_requests%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'Invalid friend'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'User not found'; end if;
  if public.are_friends(auth.uid(), p_user_id) then return 'already_friends'; end if;

  select * into reverse_request
  from public.friend_requests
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

create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  changed_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.friend_requests
  set status = case when p_accept then 'accepted' else 'declined' end,
      updated_at = now()
  where id = p_request_id
    and receiver_id = auth.uid()
    and status = 'pending'
  returning id into changed_id;
  if changed_id is null then return 'not_found'; end if;
  return case when p_accept then 'accepted' else 'declined' end;
end;
$$;
revoke all on function public.respond_friend_request(uuid,boolean) from public, anon;
grant execute on function public.respond_friend_request(uuid,boolean) to authenticated;

create or replace function public.remove_friend(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare affected integer;
begin
  if auth.uid() is null or p_user_id is null or p_user_id = auth.uid() then
    raise exception 'Invalid friend';
  end if;
  delete from public.friend_requests
  where status = 'accepted'
    and (
      (sender_id = auth.uid() and receiver_id = p_user_id)
      or (sender_id = p_user_id and receiver_id = auth.uid())
    );
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;
revoke all on function public.remove_friend(uuid) from public, anon;
grant execute on function public.remove_friend(uuid) to authenticated;

-- Replace the permissive direct-chat insert policies so the friends-only rule
-- cannot be bypassed by the legacy group-chat policy.
drop policy if exists "Users can start conversations" on public.conversations;
create policy "Users can start conversations"
  on public.conversations for insert to authenticated
  with check (
    user_one = auth.uid()
    and user_one <> user_two
    and coalesce(is_group, false) = false
    and public.can_message_user(user_two)
  );

drop policy if exists "Participants can send messages as themselves" on public.messages;
drop policy if exists "Group members send messages" on public.messages;
create policy "Participants can send messages with privacy checks"
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          (
            coalesce(c.is_group, false) = false
            and (c.user_one = auth.uid() or c.user_two = auth.uid())
            and public.can_message_user(
              case when c.user_one = auth.uid() then c.user_two else c.user_one end
            )
          )
          or
          (
            coalesce(c.is_group, false) = true
            and exists (
              select 1 from public.conversation_members cm
              where cm.conversation_id = c.id and cm.user_id = auth.uid()
            )
          )
        )
    )
  );

commit;
