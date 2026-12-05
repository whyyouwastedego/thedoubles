-- Board chat and catalog editor role.
-- Apply after 202612050005_profile_pins_verification.sql.

alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('admin','moderator','user','librarian'));

create or replace function public.is_librarian()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role in ('admin','librarian')
  );
$$;
revoke all on function public.is_librarian() from public, anon;
grant execute on function public.is_librarian() to authenticated;

alter table if exists public.literature
  add column if not exists created_by uuid references auth.users(id) on delete set null;

drop policy if exists "Catalog editors insert literature" on public.literature;
create policy "Catalog editors insert literature" on public.literature
  for insert to authenticated with check (public.is_librarian());
drop policy if exists "Catalog editors update literature" on public.literature;
create policy "Catalog editors update literature" on public.literature
  for update to authenticated using (public.is_librarian()) with check (public.is_librarian());
drop policy if exists "Catalog editors delete literature" on public.literature;
create policy "Catalog editors delete literature" on public.literature
  for delete to authenticated using (public.is_admin());
grant insert, update, delete on public.literature to authenticated;

create table if not exists public.board_chat_messages (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists board_chat_messages_board_created_idx
  on public.board_chat_messages(board_id,created_at);

alter table public.board_chat_messages enable row level security;
drop policy if exists "Board members read board chat" on public.board_chat_messages;
create policy "Board members read board chat" on public.board_chat_messages
  for select to authenticated using (
    exists (select 1 from public.board_members m where m.board_id = board_chat_messages.board_id and m.user_id = auth.uid())
  );
drop policy if exists "Board members send board chat" on public.board_chat_messages;
create policy "Board members send board chat" on public.board_chat_messages
  for insert to authenticated with check (
    user_id = auth.uid() and exists (
      select 1 from public.board_members m where m.board_id = board_chat_messages.board_id and m.user_id = auth.uid()
    )
  );
grant select,insert on public.board_chat_messages to authenticated;

-- Invitations are explicit, single-recipient records. The recipient joins only
-- through the checked SECURITY DEFINER RPC below.
create table if not exists public.board_invitations (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_at timestamptz not null default now()
);
create unique index if not exists board_invitations_one_pending_idx on public.board_invitations(board_id,invitee_id) where status='pending';
alter table public.board_invitations enable row level security;
drop policy if exists "Board participants can read their invitations" on public.board_invitations;
create policy "Board participants can read their invitations" on public.board_invitations
  for select to authenticated using (inviter_id=auth.uid() or invitee_id=auth.uid());
drop policy if exists "Board owners create invitations" on public.board_invitations;
create policy "Board owners create invitations" on public.board_invitations
  for insert to authenticated with check (
    inviter_id=auth.uid() and exists (
      select 1 from public.boards b where b.id=board_id and b.owner_id=auth.uid()
    )
  );
grant select,insert on public.board_invitations to authenticated;

create or replace function public.accept_board_invitation(invitation_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare invitation public.board_invitations%rowtype;
begin
  select * into invitation from public.board_invitations
  where id=invitation_id and invitee_id=auth.uid() and status='pending'
  for update;
  if not found then raise exception 'Invitation not found or already used'; end if;
  insert into public.board_members(board_id,user_id,role)
  values(invitation.board_id,auth.uid(),'member')
  on conflict(board_id,user_id) do nothing;
  update public.board_invitations set status='accepted' where id=invitation.id;
end;
$$;
revoke all on function public.accept_board_invitation(uuid) from public,anon;
grant execute on function public.accept_board_invitation(uuid) to authenticated;
