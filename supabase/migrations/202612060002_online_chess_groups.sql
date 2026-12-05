-- Online chess rooms and safe group-chat membership management.
begin;

create table if not exists public.chess_games (
  id uuid primary key default gen_random_uuid(),
  white_id uuid not null references auth.users(id) on delete cascade,
  black_id uuid references auth.users(id) on delete set null,
  invite_code text not null unique,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  turn text not null default 'w' check (turn in ('w','b')),
  status text not null default 'waiting' check (status in ('waiting','active','finished')),
  moves text[] not null default array[]::text[],
  last_move text,
  result text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chess_games_white_updated_idx on public.chess_games(white_id, updated_at desc);
create index if not exists chess_games_black_updated_idx on public.chess_games(black_id, updated_at desc);
create index if not exists chess_games_invite_code_idx on public.chess_games(invite_code);

alter table public.chess_games enable row level security;
drop policy if exists "Chess players can view their games" on public.chess_games;
create policy "Chess players can view their games"
  on public.chess_games for select to authenticated
  using (white_id = (select auth.uid()) or black_id = (select auth.uid()));

revoke all on public.chess_games from anon, authenticated;
grant select on public.chess_games to authenticated;

create or replace function public.create_chess_game()
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  creator uuid := auth.uid();
  new_id uuid;
begin
  if creator is null then raise exception 'Authentication required'; end if;
  insert into public.chess_games(white_id, invite_code)
  values (creator, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
  returning id into new_id;
  return new_id;
end;
$function$;

create or replace function public.join_chess_game(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  joiner uuid := auth.uid();
  target public.chess_games%rowtype;
begin
  if joiner is null then raise exception 'Authentication required'; end if;
  select * into target
  from public.chess_games
  where invite_code = upper(trim(coalesce(p_invite_code, '')))
    and status = 'waiting'
  for update;
  if not found then raise exception 'Game invite was not found or is no longer available'; end if;
  if target.white_id = joiner then raise exception 'You created this game; share the invite with another player'; end if;
  update public.chess_games
    set black_id = joiner, status = 'active', updated_at = now()
    where id = target.id;
  return target.id;
end;
$function$;

create or replace function public.submit_chess_move(
  p_game_id uuid,
  p_expected_fen text,
  p_next_fen text,
  p_move text,
  p_next_turn text,
  p_finished boolean default false,
  p_result text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  player uuid := auth.uid();
  target public.chess_games%rowtype;
  fen_rank text;
  fen_rank_number integer;
  file_number integer;
  rank_cursor integer := 0;
  fen_char text;
  origin_piece text;
  i integer;
begin
  if player is null then raise exception 'Authentication required'; end if;
  select * into target from public.chess_games where id = p_game_id for update;
  if not found then raise exception 'Game not found'; end if;
  if target.status <> 'active' then raise exception 'This game is not active'; end if;
  if target.fen <> p_expected_fen then raise exception 'The position has changed; refresh the game'; end if;
  if (target.turn = 'w' and target.white_id <> player)
     or (target.turn = 'b' and (target.black_id is null or target.black_id <> player)) then
    raise exception 'It is not your turn';
  end if;
  if p_next_turn is null or p_next_turn not in ('w','b') or p_next_turn = target.turn then
    raise exception 'Invalid next turn';
  end if;
  if p_next_fen is null or length(p_next_fen) > 160
     or array_length(string_to_array(trim(p_next_fen), ' '), 1) is distinct from 6 then
    raise exception 'Invalid chess position';
  end if;
  if split_part(trim(p_next_fen), ' ', 2) is distinct from p_next_turn
     or split_part(target.fen, ' ', 2) is distinct from target.turn then
    raise exception 'Chess position turn does not match the game turn';
  end if;
  if coalesce(p_move, '') !~ '^[a-h][1-8][a-h][1-8][qrbn]?
  update public.chess_games
    set fen = p_next_fen,
        turn = p_next_turn,
        moves = array_append(coalesce(moves, array[]::text[]), p_move),
        last_move = p_move,
        status = case when coalesce(p_finished, false) then 'finished' else 'active' end,
        result = case when coalesce(p_finished, false) then left(coalesce(p_result, 'Game finished'), 160) else null end,
        updated_at = now()
    where id = p_game_id;
  return p_game_id;
end;
$function$;

revoke all on function public.create_chess_game() from public, anon;
revoke all on function public.join_chess_game(text) from public, anon;
revoke all on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_chess_game() to authenticated;
grant execute on function public.join_chess_game(text) to authenticated;
grant execute on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) to authenticated;

create or replace function public.leave_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is not distinct from auth.uid() then raise exception 'The owner must delete the group instead of leaving it'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$function$;

create or replace function public.delete_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is distinct from auth.uid() then raise exception 'Only the group owner can delete this chat'; end if;
  delete from public.messages where conversation_id = p_conversation_id;
  delete from public.conversation_members where conversation_id = p_conversation_id;
  delete from public.conversations where id = p_conversation_id;
end;
$function$;

revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.delete_group_conversation(uuid) from public, anon;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.delete_group_conversation(uuid) to authenticated;

do $publication$
declare target_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach target_table in array array['chess_games', 'board_items', 'board_chat_messages']
    loop
      if to_regclass('public.' || target_table) is not null
         and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = target_table
         ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$publication$;

commit;
 then
    raise exception 'Invalid move notation';
  end if;

  -- Ensure the move starts from a square occupied by the authenticated player's side.
  fen_rank_number := 9 - substring(p_move, 2, 1)::integer;
  file_number := ascii(substring(p_move, 1, 1)) - ascii('a') + 1;
  fen_rank := split_part(split_part(target.fen, ' ', 1), '/', fen_rank_number);
  for i in 1..length(coalesce(fen_rank, '')) loop
    fen_char := substring(fen_rank, i, 1);
    if fen_char ~ '^[1-8]
  update public.chess_games
    set fen = p_next_fen,
        turn = p_next_turn,
        moves = array_append(coalesce(moves, array[]::text[]), p_move),
        last_move = p_move,
        status = case when coalesce(p_finished, false) then 'finished' else 'active' end,
        result = case when coalesce(p_finished, false) then left(coalesce(p_result, 'Game finished'), 160) else null end,
        updated_at = now()
    where id = p_game_id;
  return p_game_id;
end;
$function$;

revoke all on function public.create_chess_game() from public, anon;
revoke all on function public.join_chess_game(text) from public, anon;
revoke all on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_chess_game() to authenticated;
grant execute on function public.join_chess_game(text) to authenticated;
grant execute on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) to authenticated;

create or replace function public.leave_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner = auth.uid() then raise exception 'The owner must delete the group instead of leaving it'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$function$;

create or replace function public.delete_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is distinct from auth.uid() then raise exception 'Only the group owner can delete this chat'; end if;
  delete from public.messages where conversation_id = p_conversation_id;
  delete from public.conversation_members where conversation_id = p_conversation_id;
  delete from public.conversations where id = p_conversation_id;
end;
$function$;

revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.delete_group_conversation(uuid) from public, anon;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.delete_group_conversation(uuid) to authenticated;

do $publication$
declare target_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach target_table in array array['chess_games', 'board_items', 'board_chat_messages']
    loop
      if to_regclass('public.' || target_table) is not null
         and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = target_table
         ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$publication$;

commit;
 then
      rank_cursor := rank_cursor + fen_char::integer;
    else
      rank_cursor := rank_cursor + 1;
      if rank_cursor = file_number then
        origin_piece := fen_char;
        exit;
      end if;
    end if;
  end loop;
  if origin_piece is null
     or (target.turn = 'w' and origin_piece !~ '^[KQRBNP]
  update public.chess_games
    set fen = p_next_fen,
        turn = p_next_turn,
        moves = array_append(coalesce(moves, array[]::text[]), p_move),
        last_move = p_move,
        status = case when coalesce(p_finished, false) then 'finished' else 'active' end,
        result = case when coalesce(p_finished, false) then left(coalesce(p_result, 'Game finished'), 160) else null end,
        updated_at = now()
    where id = p_game_id;
  return p_game_id;
end;
$function$;

revoke all on function public.create_chess_game() from public, anon;
revoke all on function public.join_chess_game(text) from public, anon;
revoke all on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_chess_game() to authenticated;
grant execute on function public.join_chess_game(text) to authenticated;
grant execute on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) to authenticated;

create or replace function public.leave_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner = auth.uid() then raise exception 'The owner must delete the group instead of leaving it'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$function$;

create or replace function public.delete_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is distinct from auth.uid() then raise exception 'Only the group owner can delete this chat'; end if;
  delete from public.messages where conversation_id = p_conversation_id;
  delete from public.conversation_members where conversation_id = p_conversation_id;
  delete from public.conversations where id = p_conversation_id;
end;
$function$;

revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.delete_group_conversation(uuid) from public, anon;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.delete_group_conversation(uuid) to authenticated;

do $publication$
declare target_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach target_table in array array['chess_games', 'board_items', 'board_chat_messages']
    loop
      if to_regclass('public.' || target_table) is not null
         and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = target_table
         ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$publication$;

commit;
)
     or (target.turn = 'b' and origin_piece !~ '^[kqrbnp]
  update public.chess_games
    set fen = p_next_fen,
        turn = p_next_turn,
        moves = array_append(coalesce(moves, array[]::text[]), p_move),
        last_move = p_move,
        status = case when coalesce(p_finished, false) then 'finished' else 'active' end,
        result = case when coalesce(p_finished, false) then left(coalesce(p_result, 'Game finished'), 160) else null end,
        updated_at = now()
    where id = p_game_id;
  return p_game_id;
end;
$function$;

revoke all on function public.create_chess_game() from public, anon;
revoke all on function public.join_chess_game(text) from public, anon;
revoke all on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_chess_game() to authenticated;
grant execute on function public.join_chess_game(text) to authenticated;
grant execute on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) to authenticated;

create or replace function public.leave_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner = auth.uid() then raise exception 'The owner must delete the group instead of leaving it'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$function$;

create or replace function public.delete_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is distinct from auth.uid() then raise exception 'Only the group owner can delete this chat'; end if;
  delete from public.messages where conversation_id = p_conversation_id;
  delete from public.conversation_members where conversation_id = p_conversation_id;
  delete from public.conversations where id = p_conversation_id;
end;
$function$;

revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.delete_group_conversation(uuid) from public, anon;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.delete_group_conversation(uuid) to authenticated;

do $publication$
declare target_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach target_table in array array['chess_games', 'board_items', 'board_chat_messages']
    loop
      if to_regclass('public.' || target_table) is not null
         and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = target_table
         ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$publication$;

commit;
) then
    raise exception 'You can only move your own piece';
  end if;
  update public.chess_games
    set fen = p_next_fen,
        turn = p_next_turn,
        moves = array_append(coalesce(moves, array[]::text[]), p_move),
        last_move = p_move,
        status = case when coalesce(p_finished, false) then 'finished' else 'active' end,
        result = case when coalesce(p_finished, false) then left(coalesce(p_result, 'Game finished'), 160) else null end,
        updated_at = now()
    where id = p_game_id;
  return p_game_id;
end;
$function$;

revoke all on function public.create_chess_game() from public, anon;
revoke all on function public.join_chess_game(text) from public, anon;
revoke all on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_chess_game() to authenticated;
grant execute on function public.join_chess_game(text) to authenticated;
grant execute on function public.submit_chess_move(uuid, text, text, text, text, boolean, text) to authenticated;

create or replace function public.leave_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner = auth.uid() then raise exception 'The owner must delete the group instead of leaving it'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$function$;

create or replace function public.delete_group_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  is_group_chat boolean;
  chat_owner uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select is_group, created_by into is_group_chat, chat_owner
  from public.conversations where id = p_conversation_id;
  if not found or not coalesce(is_group_chat, false) then raise exception 'Group chat not found'; end if;
  if chat_owner is distinct from auth.uid() then raise exception 'Only the group owner can delete this chat'; end if;
  delete from public.messages where conversation_id = p_conversation_id;
  delete from public.conversation_members where conversation_id = p_conversation_id;
  delete from public.conversations where id = p_conversation_id;
end;
$function$;

revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.delete_group_conversation(uuid) from public, anon;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.delete_group_conversation(uuid) to authenticated;

do $publication$
declare target_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach target_table in array array['chess_games', 'board_items', 'board_chat_messages']
    loop
      if to_regclass('public.' || target_table) is not null
         and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = target_table
         ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$publication$;

commit;
