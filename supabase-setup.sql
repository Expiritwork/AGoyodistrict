create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default 'Church member',
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete restrict,
  author_name text not null default 'AGoyodistrict',
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 8000),
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default 'Church member',
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists comments_post_created_idx on public.comments (post_id, created_at);
create index if not exists likes_post_idx on public.likes (post_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 80), ''), 'Church member')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.set_content_author_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select coalesce(nullif(p.full_name, ''), 'Church member')
  into new.author_name
  from public.profiles as p
  where p.id = new.author_id;
  return new;
end;
$$;

drop trigger if exists set_post_author_name on public.posts;
create trigger set_post_author_name
  before insert on public.posts
  for each row execute function public.set_content_author_name();

drop trigger if exists set_comment_author_name on public.comments;
create trigger set_comment_author_name
  before insert on public.comments
  for each row execute function public.set_content_author_name();

create or replace function public.get_post_like_counts()
returns table (post_id uuid, like_count bigint, liked_by_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.post_id,
         count(*)::bigint,
         coalesce(bool_or(l.user_id = (select auth.uid())), false)
  from public.likes as l
  group by l.post_id;
$$;

revoke all on function public.get_post_like_counts() from public;
grant execute on function public.get_post_like_counts() to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;

drop policy if exists "Members can read their own profile" on public.profiles;
create policy "Members can read their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "Published news is public" on public.posts;
create policy "Published news is public"
  on public.posts for select to anon, authenticated
  using (true);

drop policy if exists "Administrators can publish news" on public.posts;
create policy "Administrators can publish news"
  on public.posts for insert to authenticated
  with check (public.is_admin() and author_id = (select auth.uid()));

drop policy if exists "Administrators can remove news" on public.posts;
create policy "Administrators can remove news"
  on public.posts for delete to authenticated
  using (public.is_admin());

drop policy if exists "News comments are public" on public.comments;
create policy "News comments are public"
  on public.comments for select to anon, authenticated
  using (true);

drop policy if exists "Members can comment" on public.comments;
create policy "Members can comment"
  on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()));

drop policy if exists "Authors and administrators can remove comments" on public.comments;
create policy "Authors and administrators can remove comments"
  on public.comments for delete to authenticated
  using (author_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Members can read their own likes" on public.likes;
create policy "Members can read their own likes"
  on public.likes for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can like news" on public.likes;
create policy "Members can like news"
  on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Members can remove their own likes" on public.likes;
create policy "Members can remove their own likes"
  on public.likes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select on public.profiles to authenticated;
grant select on public.posts, public.comments to anon, authenticated;
grant insert, delete on public.posts to authenticated;
grant insert, delete on public.comments to authenticated;
grant select, insert, delete on public.likes to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'church-news',
  'church-news',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Church news photos are public" on storage.objects;
create policy "Church news photos are public"
  on storage.objects for select to public
  using (bucket_id = 'church-news');

drop policy if exists "Administrators can upload church photos" on storage.objects;
create policy "Administrators can upload church photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'church-news' and public.is_admin());

drop policy if exists "Administrators can update church photos" on storage.objects;
create policy "Administrators can update church photos"
  on storage.objects for update to authenticated
  using (bucket_id = 'church-news' and public.is_admin())
  with check (bucket_id = 'church-news' and public.is_admin());

drop policy if exists "Administrators can remove church photos" on storage.objects;
create policy "Administrators can remove church photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'church-news' and public.is_admin());
