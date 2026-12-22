# Member accounts and church news setup

The website's member accounts, comments, likes, and admin publishing use Supabase. These features remain inactive until the church connects its own Supabase project.

## 1. Create and configure a Supabase project

1. Create a Supabase project and open its **SQL Editor**.
2. Run the complete contents of [`supabase-setup.sql`](./supabase-setup.sql).
3. In **Project Settings → API**, copy the Project URL and the **publishable/anon key** into [`supabase-config.js`](./supabase-config.js), replacing the two `YOUR-…` placeholders.
4. Do not put a `service_role` or secret key in this website. The publishable/anon key is intended for browser use; the database and storage policies enforce access.
5. In **Authentication → URL Configuration**, set the site's deployed URL as the Site URL and add the deployed URL and local development URL to the allowed redirect URLs.
6. Configure email confirmation and password recovery to match the church's needs in **Authentication → Providers → Email**.
7. Serve the site over HTTPS (or localhost while developing). Opening the files directly with `file://` is not a supported deployment.

## 2. Grant administrator access

Church administrators must first register through `account.html` and confirm their email if email confirmation is enabled. Then run this in the Supabase SQL Editor for each approved administrator, replacing the email address:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id
  from auth.users
  where email = 'approved-admin@example.com'
);
```

Only grant the `admin` role to the small, approved group who should publish church updates and photos. New registrations always receive the `member` role. Members can comment and like; only admins can publish feed posts or upload news photos. The admin page is [`admin.html`](./admin.html).

## What is protected

- Row Level Security protects profiles, news, comments, and likes.
- A member cannot grant themselves an administrator role through the website.
- Admin role checks are enforced by database policies for both news publishing and photo uploads; hiding the admin form is not the security boundary.
- News photos are publicly readable so they can appear on the public church website, but only admins can upload, replace, or delete them.
- Public like counts are returned without exposing the members' user IDs.
