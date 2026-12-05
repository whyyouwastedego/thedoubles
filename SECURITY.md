# Security and Supabase setup

## Apply the database changes

Run the SQL migrations in order in the Supabase SQL Editor:

1. `202612050002_community_media_polls.sql`
2. `202612050003_profile_social_admin_security.sql`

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
