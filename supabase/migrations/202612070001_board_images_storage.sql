-- Private image storage for collaborative investigation boards.
-- Paths are stored as: <board_id>/<uploader_user_id>/<file_name>.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'board-images',
  'board-images',
  false,
  8388608,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update
set public = false,
    file_size_limit = 8388608,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Board members read board images" on storage.objects;
create policy "Board members read board images"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'board-images'
  and array_length(storage.foldername(name), 1) >= 2
  and exists (
    select 1
    from public.board_members m
    where m.board_id::text = (storage.foldername(name))[1]
      and m.user_id = auth.uid()
  )
);

drop policy if exists "Board members upload their own board images" on storage.objects;
create policy "Board members upload their own board images"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'board-images'
  and array_length(storage.foldername(name), 1) >= 2
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.board_members m
    where m.board_id::text = (storage.foldername(name))[1]
      and m.user_id = auth.uid()
  )
);

drop policy if exists "Board members update their own board images" on storage.objects;
create policy "Board members update their own board images"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'board-images'
  and array_length(storage.foldername(name), 1) >= 2
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.board_members m
    where m.board_id::text = (storage.foldername(name))[1]
      and m.user_id = auth.uid()
  )
)
with check (
  bucket_id = 'board-images'
  and array_length(storage.foldername(name), 1) >= 2
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.board_members m
    where m.board_id::text = (storage.foldername(name))[1]
      and m.user_id = auth.uid()
  )
);

drop policy if exists "Board members delete their own board images" on storage.objects;
create policy "Board members delete their own board images"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'board-images'
  and array_length(storage.foldername(name), 1) >= 2
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.board_members m
    where m.board_id::text = (storage.foldername(name))[1]
      and m.user_id = auth.uid()
  )
);

commit;
