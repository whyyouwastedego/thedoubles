-- Board chat and catalog editor role.
-- Apply after 202612050005_profile_pins_verification.sql.

alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('admin','moderator','librarian'));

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
  for delete to authenticated using (public.is_librarian());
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
