-- Full PDF uploads for the on-site literature reader.
-- Apply after 202612050007_group_conversations.sql.

alter table public.literature
  add column if not exists pdf_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('literature-pdfs', 'literature-pdfs', true, 52428800, array['application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read literature PDFs" on storage.objects;
create policy "Public can read literature PDFs" on storage.objects
  for select to public using (bucket_id = 'literature-pdfs');

drop policy if exists "Catalog editors upload literature PDFs" on storage.objects;
create policy "Catalog editors upload literature PDFs" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'literature-pdfs'
    and public.is_librarian()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Admins delete literature PDFs" on storage.objects;
create policy "Admins delete literature PDFs" on storage.objects
  for delete to authenticated using (
    bucket_id = 'literature-pdfs' and public.is_admin()
  );
