-- Community media, polls and profile banners.
-- Apply once in Supabase SQL Editor. No dynamic SQL is used.

alter table public.posts
  add column if not exists image_url text;

alter table public.profiles
  add column if not exists banner_url text;

create table if not exists public.post_polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.posts(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 240),
  created_at timestamptz not null default now()
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.post_polls(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 120),
  position smallint not null check (position between 0 and 9),
  unique (poll_id, position),
  unique (poll_id, id)
);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.post_polls(id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint poll_votes_one_per_user unique (poll_id, user_id),
  constraint poll_votes_option_belongs_to_poll
    foreign key (poll_id, option_id)
    references public.poll_options(poll_id, id) on delete cascade
);

create index if not exists post_polls_post_id_idx on public.post_polls(post_id);
create index if not exists poll_options_poll_id_idx on public.poll_options(poll_id, position);
create index if not exists poll_votes_poll_id_idx on public.poll_votes(poll_id);

alter table public.post_polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists "Authenticated users can read polls" on public.post_polls;
create policy "Authenticated users can read polls" on public.post_polls
  for select to authenticated using (true);
drop policy if exists "Authors can create polls on own posts" on public.post_polls;
create policy "Authors can create polls on own posts" on public.post_polls
  for insert to authenticated with check (
    exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid())
  );
drop policy if exists "Authors can delete polls on own posts" on public.post_polls;
create policy "Authors can delete polls on own posts" on public.post_polls
  for delete to authenticated using (
    exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid())
  );

drop policy if exists "Authenticated users can read poll options" on public.poll_options;
create policy "Authenticated users can read poll options" on public.poll_options
  for select to authenticated using (true);
drop policy if exists "Authors can add options to own polls" on public.poll_options;
create policy "Authors can add options to own polls" on public.poll_options
  for insert to authenticated with check (
    exists (
      select 1 from public.post_polls q
      join public.posts p on p.id = q.post_id
      where q.id = poll_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "Authenticated users can read poll votes" on public.poll_votes;
create policy "Authenticated users can read poll votes" on public.poll_votes
  for select to authenticated using (true);
drop policy if exists "Users can vote once on a poll" on public.poll_votes;
create policy "Users can vote once on a poll" on public.poll_votes
  for insert to authenticated with check (auth.uid() = user_id);

grant select, insert, delete on public.post_polls to authenticated;
grant select, insert on public.poll_options to authenticated;
grant select, insert on public.poll_votes to authenticated;

-- Public read access for post/profile images; uploads are restricted to a user's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-media', 'community-media', true, 8388608,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Community media is publicly readable" on storage.objects;
create policy "Community media is publicly readable" on storage.objects
  for select using (bucket_id = 'community-media');

drop policy if exists "Users upload community media to own folder" on storage.objects;
create policy "Users upload community media to own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own community media" on storage.objects;
create policy "Users update own community media" on storage.objects
  for update to authenticated using (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own community media" on storage.objects;
create policy "Users delete own community media" on storage.objects
  for delete to authenticated using (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Profile edits must be limited to the authenticated owner.
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update to authenticated using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
