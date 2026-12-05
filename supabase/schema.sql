create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.literature (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  genre text,
  description text,
  content text,
  source_url text,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

alter table public.user_roles enable row level security;
alter table public.literature enable row level security;

drop policy if exists "Users can read their own role" on public.user_roles;
create policy "Users can read their own role"
on public.user_roles for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Published literature is readable" on public.literature;
create policy "Published literature is readable"
on public.literature for select
to anon, authenticated
using (published = true or (select public.is_admin()));

drop policy if exists "Admins can insert literature" on public.literature;
create policy "Admins can insert literature"
on public.literature for insert
to authenticated
with check ((select public.is_admin()));

drop policy if exists "Admins can update literature" on public.literature;
create policy "Admins can update literature"
on public.literature for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Admins can delete literature" on public.literature;
create policy "Admins can delete literature"
on public.literature for delete
to authenticated
using ((select public.is_admin()));

create index if not exists literature_published_created_idx
on public.literature (published, created_at desc);

-- После регистрации владельца назначьте ему роль администратора в SQL Editor:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'YOUR_EMAIL' 
-- on conflict (user_id) do update set role = 'admin';


-- User profiles and automatic role/profile provisioning
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,24}$')
);

alter table public.profiles enable row level security;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
on public.profiles for select to authenticated using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_name text;
begin
  base_name := coalesce(nullif(split_part(new.email, '@', 1), ''), 'member');
  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id) do nothing;

  insert into public.profiles (user_id, username, display_name)
  values (
    new.id,
    'user_' || replace(substring(new.id::text from 1 for 8), '-', ''),
    left(base_name, 48)
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Backfill existing accounts that were created before this trigger.
insert into public.user_roles (user_id, role)
select id, 'user' from auth.users
on conflict (user_id) do nothing;

insert into public.profiles (user_id, username, display_name)
select
  id,
  'user_' || replace(substring(id::text from 1 for 8), '-', ''),
  left(coalesce(nullif(split_part(email, '@', 1), ''), 'member'), 48)
from auth.users
on conflict (user_id) do nothing;

-- Public avatar bucket; write access is restricted to each user's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "Avatar images are publicly readable" on storage.objects;
create policy "Avatar images are publicly readable"
on storage.objects for select using (bucket_id = 'avatars');

drop policy if exists "Users upload their own avatar" on storage.objects;
create policy "Users upload their own avatar"
on storage.objects for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users update their own avatar" on storage.objects;
create policy "Users update their own avatar"
on storage.objects for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete their own avatar" on storage.objects;
create policy "Users delete their own avatar"
on storage.objects for delete to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);



-- Private one-to-one chats
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_one uuid not null references auth.users(id) on delete cascade,
  user_two uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_distinct_users check (user_one <> user_two)
);

create unique index if not exists conversations_pair_unique
on public.conversations (least(user_one, user_two), greatest(user_one, user_two));

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
on public.messages (conversation_id, created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Participants can view conversations" on public.conversations;
create policy "Participants can view conversations"
on public.conversations for select to authenticated
using ((select auth.uid()) = user_one or (select auth.uid()) = user_two);

drop policy if exists "Users can start conversations" on public.conversations;
create policy "Users can start conversations"
on public.conversations for insert to authenticated
with check ((select auth.uid()) = user_one and user_one <> user_two);

drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages"
on public.messages for select to authenticated
using (exists (
  select 1 from public.conversations c
  where c.id = conversation_id
    and ((select auth.uid()) = c.user_one or (select auth.uid()) = c.user_two)
));

drop policy if exists "Participants can send messages as themselves" on public.messages;
create policy "Participants can send messages as themselves"
on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and ((select auth.uid()) = c.user_one or (select auth.uid()) = c.user_two)
  )
);

-- Keep conversation ordering current without granting clients broad UPDATE access.
create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists touch_conversation_after_message on public.messages;
create trigger touch_conversation_after_message
after insert on public.messages
for each row execute procedure public.touch_conversation_on_message();


-- Private image attachments in direct messages.
alter table public.messages alter column body drop not null;
alter table public.messages add column if not exists attachment_path text;
alter table public.messages add column if not exists attachment_name text;
alter table public.messages add column if not exists attachment_type text;
alter table public.messages drop constraint if exists messages_body_or_attachment_check;
alter table public.messages add constraint messages_body_or_attachment_check
check ((body is not null and char_length(body) between 1 and 5000) or attachment_path is not null);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('chat-attachments','chat-attachments',false,8388608,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=false,file_size_limit=8388608,
allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "Chat participants can read attachments" on storage.objects;
create policy "Chat participants can read attachments" on storage.objects
for select to authenticated using (
 bucket_id='chat-attachments' and exists (
  select 1 from public.conversations c
  where c.id::text=(storage.foldername(name))[1]
    and ((select auth.uid())=c.user_one or (select auth.uid())=c.user_two)
 )
);
drop policy if exists "Chat participants can upload attachments" on storage.objects;
create policy "Chat participants can upload attachments" on storage.objects
for insert to authenticated with check (
 bucket_id='chat-attachments' and (storage.foldername(name))[2]=(select auth.uid())::text
 and exists (
  select 1 from public.conversations c
  where c.id::text=(storage.foldername(name))[1]
    and ((select auth.uid())=c.user_one or (select auth.uid())=c.user_two)
 )
);

-- Shared canvas items.
create table if not exists public.board_items (
 id uuid primary key,
 board_id text not null default 'main',
 data jsonb not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists board_items_board_created_idx on public.board_items(board_id,created_at);
alter table public.board_items enable row level security;
drop policy if exists "Members can view shared board" on public.board_items;
create policy "Members can view shared board" on public.board_items
for select to authenticated using (true);
drop policy if exists "Members can create shared board items" on public.board_items;
create policy "Members can create shared board items" on public.board_items
for insert to authenticated with check (true);
drop policy if exists "Members can update shared board items" on public.board_items;
create policy "Members can update shared board items" on public.board_items
for update to authenticated using (true) with check (true);
drop policy if exists "Members can delete shared board items" on public.board_items;
create policy "Members can delete shared board items" on public.board_items
for delete to authenticated using (true);


-- Personal offline / invited collaborative boards.
create table if not exists public.boards (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(name) between 1 and 100),
 owner_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.board_members (
 board_id uuid not null references public.boards(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check (role in ('owner','member')),
 created_at timestamptz not null default now(),
 primary key (board_id,user_id)
);
create index if not exists board_members_user_idx on public.board_members(user_id);

-- Automatically register the creator as the first board member.
create or replace function public.add_board_owner_membership()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
 insert into public.board_members(board_id,user_id,role)
 values (new.id,new.owner_id,'owner')
 on conflict (board_id,user_id) do nothing;
 return new;
end;
$function$;
drop trigger if exists add_board_owner_membership_after_insert on public.boards;
create trigger add_board_owner_membership_after_insert
after insert on public.boards
for each row execute procedure public.add_board_owner_membership();

alter table public.boards enable row level security;
alter table public.board_members enable row level security;

drop policy if exists "Board members can view their boards" on public.boards;
create policy "Board members can view their boards" on public.boards
for select to authenticated using (
 exists (select 1 from public.board_members m where m.board_id=id and m.user_id=(select auth.uid()))
);
drop policy if exists "Users can create boards they own" on public.boards;
create policy "Users can create boards they own" on public.boards
for insert to authenticated with check (owner_id=(select auth.uid()));
drop policy if exists "Owners can rename their boards" on public.boards;
create policy "Owners can rename their boards" on public.boards
for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
drop policy if exists "Owners can delete their boards" on public.boards;
create policy "Owners can delete their boards" on public.boards
for delete to authenticated using (owner_id=(select auth.uid()));

drop policy if exists "Board members can view membership" on public.board_members;
create policy "Board members can view membership" on public.board_members
for select to authenticated using (
 user_id=(select auth.uid()) or exists (
  select 1 from public.boards b where b.id=board_id and b.owner_id=(select auth.uid())
 )
);
drop policy if exists "Owners can invite board members" on public.board_members;
create policy "Owners can invite board members" on public.board_members
for insert to authenticated with check (
 exists (select 1 from public.boards b where b.id=board_id and b.owner_id=(select auth.uid()))
);
drop policy if exists "Owners can remove board members" on public.board_members;
create policy "Owners can remove board members" on public.board_members
for delete to authenticated using (
 exists (select 1 from public.boards b where b.id=board_id and b.owner_id=(select auth.uid()))
);

-- SECURITY DEFINER helpers avoid recursive RLS checks between boards and memberships.
create or replace function public.is_board_member(p_board_id text)
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
  select 1 from public.board_members m
  where m.board_id::text=p_board_id and m.user_id=(select auth.uid())
 );
$$;
create or replace function public.is_board_owner(p_board_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
  select 1 from public.boards b
  where b.id=p_board_id and b.owner_id=(select auth.uid())
 );
$$;

drop policy if exists "Board members can view their boards" on public.boards;
create policy "Board members can view their boards" on public.boards
for select to authenticated using (public.is_board_member(id::text));
drop policy if exists "Board members can view membership" on public.board_members;
create policy "Board members can view membership" on public.board_members
for select to authenticated using (public.is_board_member(board_id::text));
drop policy if exists "Owners can invite board members" on public.board_members;
create policy "Owners can invite board members" on public.board_members
for insert to authenticated with check (public.is_board_owner(board_id));
drop policy if exists "Owners can remove board members" on public.board_members;
create policy "Owners can remove board members" on public.board_members
for delete to authenticated using (public.is_board_owner(board_id));

-- Restrict canvas access to members of the selected board.
drop policy if exists "Members can view shared board" on public.board_items;
create policy "Members can view shared board" on public.board_items
for select to authenticated using (public.is_board_member(board_id));
drop policy if exists "Members can create shared board items" on public.board_items;
create policy "Members can create shared board items" on public.board_items
for insert to authenticated with check (public.is_board_member(board_id));
drop policy if exists "Members can update shared board items" on public.board_items;
create policy "Members can update shared board items" on public.board_items
for update to authenticated using (public.is_board_member(board_id))
with check (public.is_board_member(board_id));
drop policy if exists "Members can delete shared board items" on public.board_items;
create policy "Members can delete shared board items" on public.board_items
for delete to authenticated using (public.is_board_member(board_id));


-- Private image attachments for personal and collaborative boards.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('board-images','board-images',false,8388608,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=false,file_size_limit=8388608,
allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "Board members can view board images" on storage.objects;
create policy "Board members can view board images" on storage.objects
for select to authenticated using (
 bucket_id='board-images' and public.is_board_member((storage.foldername(name))[1])
);

drop policy if exists "Board members can upload board images" on storage.objects;
create policy "Board members can upload board images" on storage.objects
for insert to authenticated with check (
 bucket_id='board-images'
 and (storage.foldername(name))[2]=(select auth.uid())::text
 and public.is_board_member((storage.foldername(name))[1])
);

drop policy if exists "Board members can delete their board images" on storage.objects;
create policy "Board members can delete their board images" on storage.objects
for delete to authenticated using (
 bucket_id='board-images'
 and (storage.foldername(name))[2]=(select auth.uid())::text
 and public.is_board_member((storage.foldername(name))[1])
);
