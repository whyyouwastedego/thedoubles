# Security and Supabase setup

## Apply the database changes

Run the SQL migrations in order in the Supabase SQL Editor:

1. `202612050002_community_media_polls.sql`
2. `202612050003_profile_social_admin_security.sql`
3. `202612050004_social_interactions_moderation.sql`
4. `202612050005_profile_pins_verification.sql`
5. `202612050006_board_chat_librarians.sql`
6. `202612050007_group_conversations.sql`
7. `202612050008_literature_pdf_reader.sql`
8. `202612050009_community_fixes_reactions.sql` (if not already applied)
9. `202612060001_views_board_library_files.sql`
10. `202612060002_online_chess_groups.sql`
10. `202612060002_online_chess_groups.sql`

The base posts migration `202612050001_posts.sql` must already have been applied.

The migrations add the community media bucket, polls, profile banner/bio/social URL fields, row-level security policies, and a server-enforced administrator role check. Existing profile owner-update policies are retained/recreated for owner-only updates.

## Grant administrator access

Administrators are assigned explicitly by a trusted project owner in the Supabase SQL Editor. Replace the placeholder with the user's Auth UUID:

```sql
insert into public.user_roles (user_id, role)
values ('AUTH_USER_UUID_HERE', 'admin')
on conflict (user_id) do update set role = excluded.role;
```

There is deliberately no client insert/update policy or authenticated grant for `user_roles`; users cannot promote themselves. The `public.is_admin()` function is SECURITY DEFINER with an empty search_path and is used by post and media delete policies.

## Security notes

- Supabase JS query-builder calls use PostgREST parameters; user text is not concatenated into raw SQL.
- Posts are rendered as React text, not injected HTML.
- Post deletion is enforced by RLS: authors can delete their own posts and only explicitly assigned admins can delete any post. Polls, options, and votes cascade with their post.
- Polls enforce one vote per authenticated user per poll with a unique constraint; a composite foreign key ensures the chosen option belongs to that poll.
- Media uploads are restricted by bucket MIME/size limits and a storage path beginning with the authenticated user's UUID. Public reads are intentional for public profile and post images.
- Social URLs are allow-listed by host/path checks in both the UI and database constraints. Only Telegram, GitHub, Discord, and MAX are included.
- This is a code/configuration review, not a penetration test. The SQL migrations must be applied to the connected Supabase project before the new features work; verify policies in Supabase after applying them.

## Social features and moderation

Apply `202612050004_social_interactions_moderation.sql` after the profile/security migration. It creates likes, comments, post reports, and user feedback tables with RLS. Users can only create/delete their own likes, add comments as themselves, submit reports/feedback as themselves, and read their own reports/feedback. Admins (via `public.is_admin()`) can review and update moderation statuses and delete any comment. Public reads of likes/comments are intentional for public posts.

The feed supports likes, comments, sharing a post to the current user's feed, sharing a post link to a conversation, and reporting a post. The admin page is at `/admin`; user suggestions and complaints are at `/feedback`. Admin access is checked through the database RPC and is not granted by a client-side flag.

Post images are rendered in a fixed responsive media frame with `object-fit: cover`; opening the image link still displays the original uploaded file. The crop is presentational and does not modify the stored original.

## Profile pins and verification

Apply `202612050005_profile_pins_verification.sql` after migration 004. It adds a single pinned-post slot per user, with a trigger ensuring the selected post belongs to that user. Public users can read pins; only the owner can change their pin.

Verification requests are private to the applicant and administrators. Users can submit a request with a reason and optional HTTPS evidence link; a partial unique index allows only one pending request per user. Only administrators can call `public.admin_review_verification`, which updates the request and profile's verified flag in one database transaction. The function checks `public.is_admin()` server-side. Never set `profiles.is_verified` directly from client code.

## Catalog editors and board collaboration

After applying `202612050006_board_chat_librarians.sql`, a trusted project owner can assign the catalog editor role in Supabase SQL Editor:

```sql
insert into public.user_roles (user_id, role)
values ('AUTH_USER_UUID_HERE', 'librarian')
on conflict (user_id) do update set role = excluded.role;
```

Catalog editors can add and update literature records; only administrators can delete them. New entries store `created_by` so the library can show the contributor profile and verification mark. Board chat and invitations are restricted to board members and board owners; accepting an invitation is performed through the server-side `public.accept_board_invitation` function, which verifies the authenticated recipient.


## Group conversations

Apply `202612050007_group_conversations.sql` after migration 006. It adds group metadata and participant membership, migrates existing one-to-one participants into the membership table, and exposes a SECURITY DEFINER RPC that validates the signed-in creator and all selected participant IDs before creating a group. Group message reads and sends are additionally allowed only for conversation members. The group RPC accepts 3–30 participants including the creator.


## Full PDF books and on-site reader

Apply `202612050008_literature_pdf_reader.sql` after migration 007. It adds `literature.pdf_path` and a public-read PDF bucket with a 50 MB limit. Only catalog editors can upload PDFs, and uploads must be stored under their own Auth UUID folder. The library embeds only PDFs uploaded into this bucket; external source links are never treated as full books or embedded in the reader. Administrators alone can delete uploaded PDF objects.


## Community fixes and admin badge controls

Apply `202612050009_community_fixes_reactions.sql` after migration 008, unless it has already been applied. It repairs direct-chat uniqueness, adds secure shared-board creation, and provides the admin-only `admin_set_user_verified` RPC. This RPC is used to grant and revoke verification marks. Do not update `profiles.is_verified` directly from client code. The `is_board_owner(uuid)` helper retains the existing `p_board_id` input parameter name so `CREATE OR REPLACE FUNCTION` remains compatible with deployments that already have the function.

## Post views, board membership, library formats and removed reactions

Apply `202612060001_views_board_library_files.sql` after migration 009. It makes owner membership insertion during shared-board creation idempotent, adds unique-per-authenticated-user post views and the `record_post_views(uuid[])` RPC, and adds attachment metadata for literature files. The existing `literature-pdfs` bucket is expanded to accept PDF, EPUB, MOBI/AZW, FB2, DJVU, CBZ/CBR, DOC/DOCX, ODT, RTF, TXT, Markdown and HTML up to 50 MB. PDFs remain readable in the embedded reader; other formats are available as downloads. This migration also drops the retired `message_reactions` table and its stored reactions.

## Online chess and group chat controls

Apply `202612060002_online_chess_groups.sql` after `202612060001_views_board_library_files.sql`. It creates invite-code chess rooms, player assignments, game state and move history. The `create_chess_game`, `join_chess_game` and `submit_chess_move` SECURITY DEFINER RPCs require an authenticated user, enforce player membership, turn order and optimistic position matching, and publish game updates through Supabase Realtime. Group-chat members can leave through `leave_group_conversation`; only the original group creator can remove the whole group through `delete_group_conversation`. Both operations are authorized server-side.

The browser applies legal chess moves with `chess.js`; the database RPC also checks whose turn it is and rejects stale concurrent moves. This is casual online play, not a tamper-proof competitive chess server or rated matchmaking system.

## Games and shared board

The `/games` section provides local two-player chess, online invite-code rooms and Stockfish 19 lite single-threaded WebAssembly as a computer opponent with eight selectable strength settings. The lite engine is approximately 1.7 MB and does not require cross-origin isolation headers; it is smaller and weaker than the full Stockfish build. The engine is loaded as a browser worker and copied from the pinned npm package at install time. See `THIRD_PARTY_NOTICES.md` for its GPL-3.0 attribution and source links.

The shared board has been rebuilt around an Miro-style workspace: icon tool rail, sticky notes, text, rectangles, ellipses, frames, connectors, freehand drawing, image uploads, selection/resizing, color controls, zoom, fit-to-board, undo/redo, participant presence and board chat. Existing board objects and shared board storage are retained. It is an original Miro-inspired interface, not a pixel-identical or feature-complete copy of Miro.
