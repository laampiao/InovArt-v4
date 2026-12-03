-- Restrict catalog reads to the fields used by the public and editorial clients.
-- Historical neighborhood, region flags and source IDs remain on their original rows.
alter table public.artisans
  add column city text check (city is null or char_length(trim(city)) between 1 and 120);
alter table public.artisan_submissions
  add column city text check (city is null or char_length(trim(city)) between 1 and 120),
  add column website_url text,
  add column whatsapp text,
  add column public_website boolean not null default false,
  add column public_whatsapp boolean not null default false;
alter table public.artisan_contacts
  add column website_url text,
  add column whatsapp text,
  add column public_website boolean not null default false,
  add column public_whatsapp boolean not null default false;

alter table public.artisan_submissions
  add constraint artisan_submissions_website_format check (
    website_url is null or (
      char_length(website_url) <= 500
      and website_url ~* '^https://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$'
      and position(chr(92) in website_url) = 0
    )
  ),
  add constraint artisan_submissions_whatsapp_format
    check (whatsapp is null or whatsapp ~ '^[1-9][0-9]{7,14}$');
alter table public.artisan_contacts
  add constraint artisan_contacts_website_format check (
    website_url is null or (
      char_length(website_url) <= 500
      and website_url ~* '^https://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$'
      and position(chr(92) in website_url) = 0
    )
  ),
  add constraint artisan_contacts_whatsapp_format
    check (whatsapp is null or whatsapp ~ '^[1-9][0-9]{7,14}$');

revoke select on public.artisans, public.works from public, anon, authenticated;
grant select (id, slug, name, craft, bio, quote, portrait_url, status, featured,
  published_at, created_at, craft_category_id, city)
  on public.artisans to anon, authenticated;
grant select (id, artisan_id, slug, title, description, materials, year, cover_url,
  status, featured, published_at, created_at, price_cents, shipping_details)
  on public.works to anon, authenticated;

-- Allow both public client roles to see equally scoped published catalog rows.
drop policy artisans_public_read on public.artisans;
create policy artisans_public_read on public.artisans for select to anon, authenticated
  using (status = 'published');

alter table public.artisan_contacts alter column public_instagram set default false;

alter table public.public_contact_channels drop constraint public_contact_channels_kind_check;
alter table public.public_contact_channels add constraint public_contact_channels_kind_check
  check (kind in ('email', 'phone', 'instagram', 'website', 'whatsapp'));

create or replace function private.sync_public_contacts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    delete from public.public_contact_channels where artisan_id = old.artisan_id;
  end if;
  if tg_op = 'DELETE' then return old; end if;

  insert into public.public_contact_channels (artisan_id, kind, value)
  select new.artisan_id, channel.kind, channel.value
  from (values
    ('email', new.email, new.public_email),
    ('phone', new.phone, new.public_phone),
    ('instagram', new.instagram, new.public_instagram),
    ('website', new.website_url, new.public_website),
    ('whatsapp', new.whatsapp, new.public_whatsapp)
  ) as channel(kind, value, allowed)
  where channel.allowed and nullif(trim(channel.value), '') is not null;
  return new;
end
$$;

-- Serialize claims across cleanup workers and clear personal form data at the first
-- claim, even when a transient Storage error requires a later deletion attempt.
alter table public.submission_upload_sessions add column cleanup_claimed_at timestamptz;

create function public.claim_expired_submission_uploads(p_limit integer default 20)
returns table(id uuid, files jsonb, cleanup_claimed_at timestamptz)
language sql security invoker set search_path = '' as $$
  with expired as (
    select session.id
    from public.submission_upload_sessions session
    where session.expires_at <= now() - interval '5 minutes'
      and (session.cleanup_claimed_at is null or session.cleanup_claimed_at < now() - interval '5 minutes')
    order by session.expires_at
    for update skip locked
    limit least(greatest(coalesce(p_limit, 20), 1), 20)
  )
  update public.submission_upload_sessions session
    set data = '{}'::jsonb, cleanup_claimed_at = now()
  from expired
  where session.id = expired.id
  returning session.id, session.files, session.cleanup_claimed_at
$$;

revoke all on function public.claim_expired_submission_uploads(integer) from public, anon, authenticated;
grant execute on function public.claim_expired_submission_uploads(integer) to service_role;