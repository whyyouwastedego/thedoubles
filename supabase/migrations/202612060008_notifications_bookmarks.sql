-- Notifications and saved posts for The Double.
begin;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('post_like','post_comment','friend_request','friend_accepted','poll_vote')),
  entity_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_recipient_created_idx
  on public.notifications(recipient_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications(recipient_id, created_at desc) where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists "Users read their own notifications" on public.notifications;
create policy "Users read their own notifications"
  on public.notifications for select to authenticated
  using (recipient_id = auth.uid());
drop policy if exists "Users mark their own notifications read" on public.notifications;
create policy "Users mark their own notifications read"
  on public.notifications for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());
drop policy if exists "Users delete their own notifications" on public.notifications;
create policy "Users delete their own notifications"
  on public.notifications for delete to authenticated
  using (recipient_id = auth.uid());
revoke all on public.notifications from anon;
revoke update on public.notifications from authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create table if not exists public.post_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists post_bookmarks_user_created_idx
  on public.post_bookmarks(user_id, created_at desc);
alter table public.post_bookmarks enable row level security;
drop policy if exists "Users read their own bookmarks" on public.post_bookmarks;
create policy "Users read their own bookmarks"
  on public.post_bookmarks for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "Users save their own bookmarks" on public.post_bookmarks;
create policy "Users save their own bookmarks"
  on public.post_bookmarks for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "Users remove their own bookmarks" on public.post_bookmarks;
create policy "Users remove their own bookmarks"
  on public.post_bookmarks for delete to authenticated
  using (user_id = auth.uid());
grant select, insert, delete on public.post_bookmarks to authenticated;

create or replace function public.create_social_notification(
  p_recipient_id uuid, p_actor_id uuid, p_kind text, p_entity_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient_id is null or p_actor_id is null or p_recipient_id = p_actor_id then
    return;
  end if;
  insert into public.notifications(recipient_id, actor_id, kind, entity_id)
  values (p_recipient_id, p_actor_id, p_kind, p_entity_id);
end;
$$;
revoke all on function public.create_social_notification(uuid,uuid,text,uuid) from public, anon, authenticated;

create or replace function public.notify_post_like()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recipient uuid;
begin
  select p.user_id into recipient from public.posts p where p.id = new.post_id;
  perform public.create_social_notification(recipient, new.user_id, 'post_like', new.post_id);
  return new;
end;
$$;
drop trigger if exists post_like_notification on public.post_likes;
create trigger post_like_notification after insert on public.post_likes
for each row execute function public.notify_post_like();

create or replace function public.notify_post_comment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recipient uuid;
begin
  select p.user_id into recipient from public.posts p where p.id = new.post_id;
  perform public.create_social_notification(recipient, new.user_id, 'post_comment', new.post_id);
  return new;
end;
$$;
drop trigger if exists post_comment_notification on public.post_comments;
create trigger post_comment_notification after insert on public.post_comments
for each row execute function public.notify_post_comment();

create or replace function public.notify_friend_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.create_social_notification(new.receiver_id, new.sender_id, 'friend_request', new.id);
  return new;
end;
$$;
drop trigger if exists friend_request_notification on public.friend_requests;
create trigger friend_request_notification after insert on public.friend_requests
for each row execute function public.notify_friend_request();

create or replace function public.notify_friend_accepted()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from new.status then
    perform public.create_social_notification(new.sender_id, new.receiver_id, 'friend_accepted', new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists friend_accepted_notification on public.friend_requests;
create trigger friend_accepted_notification after update of status on public.friend_requests
for each row execute function public.notify_friend_accepted();

create or replace function public.notify_poll_vote()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recipient uuid; target_post uuid;
begin
  select p.user_id, p.id into recipient, target_post
  from public.post_polls q join public.posts p on p.id = q.post_id
  where q.id = new.poll_id;
  perform public.create_social_notification(recipient, new.user_id, 'poll_vote', target_post);
  return new;
end;
$$;
drop trigger if exists poll_vote_notification on public.poll_votes;
create trigger poll_vote_notification after insert on public.poll_votes
for each row execute function public.notify_poll_vote();

commit;
