-- Minimal Auth and Storage tables for exercising the application schema in PostgreSQL.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create table auth.users(
  id uuid primary key, email text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);
create table auth.identities(user_id uuid not null references auth.users(id), provider text not null, identity_data jsonb);
create function auth.jwt() returns jsonb language sql stable
as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable
as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth, storage to anon, authenticated, service_role;
create table storage.buckets(
  id text primary key, name text, "public" boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects(
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text, created_at timestamptz not null default now(), unique(bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
create function storage.foldername(path text) returns text[] language sql immutable
as $$ select regexp_split_to_array(path, '/') $$;

insert into auth.users(id, email_confirmed_at, raw_app_meta_data)
values ('a1a1a1a1-0000-4000-8000-000000000001', now(), '{"role":"admin"}');
