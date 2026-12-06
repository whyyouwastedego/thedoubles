create table if not exists public.private_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint private_notes_title_length check (char_length(title) <= 160),
  constraint private_notes_content_length check (char_length(content) <= 20000)
);
create index if not exists private_notes_user_updated_idx on public.private_notes(user_id, updated_at desc);
alter table public.private_notes enable row level security;
drop policy if exists "Users manage own notes" on public.private_notes;
create policy "Users manage own notes" on public.private_notes for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.anonymous_questions (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  question text not null,
  answer text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  constraint anonymous_questions_question_length check (char_length(question) between 3 and 2000),
  constraint anonymous_questions_answer_length check (answer is null or char_length(answer) <= 4000)
);
create index if not exists anonymous_questions_recipient_created_idx on public.anonymous_questions(recipient_id, created_at desc);
alter table public.anonymous_questions enable row level security;
drop policy if exists "Anyone can send anonymous questions" on public.anonymous_questions;
create policy "Anyone can send anonymous questions" on public.anonymous_questions for insert to anon, authenticated with check (true);
drop policy if exists "Recipients can read their questions" on public.anonymous_questions;
create policy "Recipients can read their questions" on public.anonymous_questions for select to authenticated using (auth.uid() = recipient_id);
drop policy if exists "Recipients can update their questions" on public.anonymous_questions;
create policy "Recipients can update their questions" on public.anonymous_questions for update to authenticated using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
drop policy if exists "Published anonymous answers are public" on public.anonymous_questions;
create policy "Published anonymous answers are public" on public.anonymous_questions for select to anon, authenticated using (is_published = true and answer is not null);

create table if not exists public.profile_pages (
  user_id uuid primary key references auth.users(id) on delete cascade,
  headline text not null default '',
  intro text not null default '',
  accent_color text not null default 'brass',
  updated_at timestamptz not null default now(),
  constraint profile_pages_headline_length check (char_length(headline) <= 100),
  constraint profile_pages_intro_length check (char_length(intro) <= 1000),
  constraint profile_pages_accent_check check (accent_color in ('brass','mint','blue'))
);
alter table public.profile_pages enable row level security;
drop policy if exists "Profile page settings are public" on public.profile_pages;
create policy "Profile page settings are public" on public.profile_pages for select to anon, authenticated using (true);
drop policy if exists "Users manage own profile page" on public.profile_pages;
create policy "Users manage own profile page" on public.profile_pages for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.profile_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  url text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint profile_links_label_length check (char_length(label) between 1 and 60),
  constraint profile_links_url_length check (char_length(url) between 8 and 2048)
);
create index if not exists profile_links_user_position_idx on public.profile_links(user_id, position, created_at);
alter table public.profile_links enable row level security;
drop policy if exists "Profile links are public" on public.profile_links;
create policy "Profile links are public" on public.profile_links for select to anon, authenticated using (true);
drop policy if exists "Users manage own profile links" on public.profile_links;
create policy "Users manage own profile links" on public.profile_links for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Recipients can delete their questions" on public.anonymous_questions;
create policy "Recipients can delete their questions" on public.anonymous_questions for delete to authenticated using (auth.uid() = recipient_id);

grant select, insert, update, delete on public.private_notes to authenticated;
grant select, insert, update, delete on public.anonymous_questions to authenticated;
grant select, insert on public.anonymous_questions to anon;
grant select, insert, update, delete on public.profile_pages to authenticated;
grant select on public.profile_pages to anon;
grant select, insert, update, delete on public.profile_links to authenticated;
grant select on public.profile_links to anon;
