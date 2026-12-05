-- Profile pins and administrator-approved verification.
-- Apply after 202612050004_social_interactions_moderation.sql.

alter table public.profiles add column if not exists is_verified boolean not null default false;


-- Prevent profile owners from setting or clearing the verified flag themselves.
create or replace function public.guard_profile_verified_flag()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 if new.is_verified is distinct from old.is_verified and not public.is_admin() then
   raise exception 'Only administrators can change verification status';
 end if;
 return new;
end;
$$;
drop trigger if exists profiles_verified_flag_guard on public.profiles;
create trigger profiles_verified_flag_guard before update of is_verified on public.profiles
for each row execute function public.guard_profile_verified_flag();

create table if not exists public.pinned_posts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  post_id uuid not null unique references public.posts(id) on delete cascade,
  pinned_at timestamptz not null default now()
);
alter table public.pinned_posts enable row level security;
drop policy if exists "Pinned posts are publicly readable" on public.pinned_posts;
create policy "Pinned posts are publicly readable" on public.pinned_posts for select to anon, authenticated using (true);
drop policy if exists "Users manage own pinned post" on public.pinned_posts;
create policy "Users manage own pinned post" on public.pinned_posts for all to authenticated
 using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select on public.pinned_posts to anon, authenticated;
grant insert, update, delete on public.pinned_posts to authenticated;

create or replace function public.validate_pinned_post_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 if not exists (select 1 from public.posts p where p.id = new.post_id and p.user_id = new.user_id) then
   raise exception 'You can only pin your own post';
 end if;
 return new;
end;
$$;
drop trigger if exists pinned_posts_owner_check on public.pinned_posts;
create trigger pinned_posts_owner_check before insert or update on public.pinned_posts
for each row execute function public.validate_pinned_post_owner();

create table if not exists public.verification_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check (char_length(trim(reason)) between 30 and 2000),
 evidence_url text check (evidence_url is null or evidence_url ~* '^https://'),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
 reviewed_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 reviewed_at timestamptz
);
create index if not exists verification_requests_status_created_idx on public.verification_requests(status,created_at desc);
create unique index if not exists verification_requests_one_pending_per_user on public.verification_requests(user_id) where status='pending';
alter table public.verification_requests enable row level security;
drop policy if exists "Users read own verification requests admins read all" on public.verification_requests;
create policy "Users read own verification requests admins read all" on public.verification_requests
 for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists "Users submit own verification requests" on public.verification_requests;
create policy "Users submit own verification requests" on public.verification_requests
 for insert to authenticated with check (user_id=auth.uid() and status='pending' and reviewed_by is null and reviewed_at is null);
drop policy if exists "Admins review verification requests" on public.verification_requests;
create policy "Admins review verification requests" on public.verification_requests
 for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select,insert on public.verification_requests to authenticated;
grant update on public.verification_requests to authenticated;

-- Verified status is changed only by this SECURITY DEFINER function after an admin check.
create or replace function public.admin_review_verification(
 request_id uuid, decision text, note text default null
) returns void language plpgsql security definer set search_path = ''
as $$
declare target_user uuid;
begin
 if not public.is_admin() then raise exception 'Administrator access required'; end if;
 if decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
 select user_id into target_user from public.verification_requests where id=request_id and status='pending' for update;
 if target_user is null then raise exception 'Pending request not found'; end if;
 update public.verification_requests
 set status=decision, admin_note=left(note,1000), reviewed_by=auth.uid(), reviewed_at=now()
 where id=request_id;
 update public.profiles set is_verified=(decision='approved') where user_id=target_user;
end;
$$;
revoke all on function public.admin_review_verification(uuid,text,text) from public,anon;
grant execute on function public.admin_review_verification(uuid,text,text) to authenticated;
