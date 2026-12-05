-- Repair legacy direct-chat uniqueness and tighten owner-scoped board creation.
-- Also adds per-message emoji reactions and an admin-only verification toggle.
begin;

-- Older deployments may still have the original pair-only constraint/index.
alter table public.conversations drop constraint if exists conversations_pair_unique;
drop index if exists public.conversations_pair_unique;
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.conversations'::regclass
      and contype = 'u'
      and (select array_agg(a.attname order by a.attname)
           from unnest(conkey) as k(attnum)
           join pg_attribute a on a.attrelid = 'public.conversations'::regclass and a.attnum = k.attnum)
          @> array['user_one','user_two']::name[]
  loop
    execute format('alter table public.conversations drop constraint %I', c.conname);
  end loop;
end $$;

create unique index if not exists conversations_direct_pair_unique_idx
on public.conversations (least(user_one, user_two), greatest(user_one, user_two))
where coalesce(is_group, false) = false;

-- A newly-created board is owned by the authenticated creator only.
alter table public.boards enable row level security;
drop policy if exists "Users create own boards" on public.boards;
create policy "Users create own boards" on public.boards
  for insert to authenticated with check (owner_id = auth.uid());

-- The creator must become a member so the normal member-scoped board queries work.
alter table public.board_members enable row level security;
create or replace function public.is_board_owner(target_board_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists (select 1 from public.boards b where b.id = target_board_id and b.owner_id = auth.uid());
$function$;
revoke all on function public.is_board_owner(uuid) from public, anon;
grant execute on function public.is_board_owner(uuid) to authenticated;

drop policy if exists "Owners add themselves as board member" on public.board_members;
create policy "Owners add themselves as board member" on public.board_members
  for insert to authenticated with check (
    user_id = auth.uid() and public.is_board_owner(board_id)
  );
grant insert on public.boards to authenticated;
grant insert, select on public.board_members to authenticated;

create or replace function public.create_shared_board(board_name text default 'Новая доска')
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  new_board_id uuid;
  creator_id uuid := auth.uid();
begin
  if creator_id is null then raise exception 'Authentication required'; end if;
  insert into public.boards(name, owner_id)
  values (left(coalesce(nullif(trim(board_name), ''), 'Новая доска'), 120), creator_id)
  returning id into new_board_id;
  insert into public.board_members(board_id, user_id, role)
  values (new_board_id, creator_id, 'owner');
  return new_board_id;
end;
$function$;
revoke all on function public.create_shared_board(text) from public, anon;
grant execute on function public.create_shared_board(text) to authenticated;

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','👎','😂','🔥','😮','😢','🎉')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);
create index if not exists message_reactions_message_idx on public.message_reactions(message_id);
alter table public.message_reactions enable row level security;
drop policy if exists "Conversation members read message reactions" on public.message_reactions;
create policy "Conversation members read message reactions" on public.message_reactions
  for select to authenticated using (
    exists (select 1 from public.conversation_members cm
      where cm.conversation_id = message_reactions.conversation_id and cm.user_id = auth.uid())
  );
drop policy if exists "Members add own message reactions" on public.message_reactions;
create policy "Members add own message reactions" on public.message_reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.conversation_members cm
      where cm.conversation_id = message_reactions.conversation_id and cm.user_id = auth.uid())
    and exists (select 1 from public.messages m
      where m.id = message_reactions.message_id and m.conversation_id = message_reactions.conversation_id)
  );
drop policy if exists "Users remove own message reactions" on public.message_reactions;
create policy "Users remove own message reactions" on public.message_reactions
  for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.message_reactions to authenticated;

create or replace function public.admin_set_user_verified(target_user_id uuid, verified boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  update public.profiles set is_verified = verified where user_id = target_user_id;
  if not found then raise exception 'Profile not found'; end if;
end;
$$;
revoke all on function public.admin_set_user_verified(uuid, boolean) from public, anon;
grant execute on function public.admin_set_user_verified(uuid, boolean) to authenticated;

commit;
