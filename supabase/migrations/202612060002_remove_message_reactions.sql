-- Remove the retired per-message reaction feature and its stored reactions.
-- Run after 202612060001_views_board_library_files.sql.
begin;
drop table if exists public.message_reactions;
commit;
