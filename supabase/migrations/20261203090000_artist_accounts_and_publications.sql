-- Artist ownership and private revisions supplement the existing public archive.
create table public.artist_applications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  artist_id uuid unique references public.artisans(id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'changes_requested', 'approved', 'rejected', 'suspended')),
  profile jsonb not null default '{}' check (jsonb_typeof(profile) = 'object'),
  pending_profile jsonb check (jsonb_typeof(pending_profile) = 'object'),
  profile_review_status text
    check (profile_review_status in ('draft', 'pending', 'changes_requested', 'rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('approved', 'suspended') or artist_id is not null),
  check ((pending_profile is null) = (profile_review_status is null))
);

alter table public.works
  add column availability text not null default 'available'
    check (availability in ('available', 'unavailable', 'sold')),
  add column deleted_at timestamptz,
  add constraint work_deletion_hides_catalog_entry check (deleted_at is null or status = 'archived');
grant select (availability) on public.works to anon, authenticated;

create table public.artist_work_revisions (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artisans(id) on delete cascade,
  work_id uuid references public.works(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'changes_requested', 'approved', 'published', 'rejected', 'archived')),
  content jsonb not null default '{}' check (jsonb_typeof(content) = 'object'),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index artist_applications_queue_idx on public.artist_applications(status, updated_at);
create index artist_work_revisions_queue_idx on public.artist_work_revisions(status, updated_at);
create index artist_work_revisions_owner_idx on public.artist_work_revisions(artist_id, updated_at desc);
create index artist_work_revisions_work_idx on public.artist_work_revisions(work_id);
create unique index artist_works_active_revision on public.artist_work_revisions(work_id)
  where work_id is not null and status in ('draft', 'pending', 'changes_requested', 'approved');

alter table public.artist_applications enable row level security;
alter table public.artist_work_revisions enable row level security;
revoke all on public.artist_applications, public.artist_work_revisions from public, anon, authenticated, service_role;
grant select on public.artist_applications, public.artist_work_revisions to authenticated;

create function public.is_inovart_editor()
returns boolean language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role' in ('editor', 'admin'), false)
$$;
revoke all on function public.is_inovart_editor() from public, anon;
grant execute on function public.is_inovart_editor() to authenticated;

create policy own_artist_application on public.artist_applications for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_inovart_editor()));
create policy own_artist_work_revision on public.artist_work_revisions for select to authenticated
  using (
    (select public.is_inovart_editor()) or exists (
      select 1 from public.artist_applications account
      where account.user_id = (select auth.uid()) and account.status = 'approved'
        and account.artist_id = artist_work_revisions.artist_id
    )
  );

create function private.verified_artist_user()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  user_identifier uuid := auth.uid();
begin
  if user_identifier is null or not exists (
    select 1 from auth.users where id = user_identifier and email_confirmed_at is not null
  ) then raise exception 'Verifique seu e-mail para continuar.' using errcode = '42501'; end if;
  return user_identifier;
end
$$;

create function private.artist_profile_snapshot(p_artist_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'name', a.name, 'bio', a.bio, 'city', a.city, 'portrait_path', null, 'legacy_reference', null,
    'category_ids', array(
      select category_id from public.artisan_categories where artisan_id = a.id
      order by (category_id = a.craft_category_id) desc, category_id
    ), 'email', c.email, 'phone', c.phone, 'instagram', c.instagram, 'website_url', c.website_url,
    'whatsapp', c.whatsapp, 'public_email', coalesce(c.public_email, false),
    'public_phone', coalesce(c.public_phone, false), 'public_instagram', coalesce(c.public_instagram, false),
    'public_website', coalesce(c.public_website, false), 'public_whatsapp', coalesce(c.public_whatsapp, false)
  )
  from public.artisans a left join public.artisan_contacts c on c.artisan_id = a.id
  where a.id = p_artist_id
$$;

create function private.valid_promoted_artist_media(p_url text, p_folder text)
returns boolean language sql stable set search_path = '' as $$
  select p_url is not null and exists (
    select 1 from storage.objects
    where bucket_id = 'public-media' and name = private.public_media_object_path(p_url)
      and name ~ ('^' || p_folder || '/[0-9a-f-]{36}(/image-[0-4])?\.webp$')
  )
$$;

create function public.editorial_review_artist(
  p_user_id uuid, p_decision text, p_note text default '', p_legacy_artist_id uuid default null,
  p_identity_verified boolean default false, p_portrait_url text default null,
  p_actor_id uuid default null, p_expected_updated_at timestamptz default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  editorial_role text := private.artist_editor_role(p_actor_id);
  actor uuid := coalesce(p_actor_id, auth.uid());
  application public.artist_applications;
  proposed jsonb;
  artist_identifier uuid;
  source_category uuid;
  source_label text;
  note text := nullif(trim(p_note), '');
begin
  if p_user_id = actor or p_decision is null or p_decision not in ('approved', 'changes_requested', 'rejected', 'suspended') then
    raise exception 'Decisão editorial inválida.' using errcode = '22023';
  end if;
  if char_length(note) > 3000 or (note is null and p_decision <> 'approved') then
    raise exception 'Descreva a decisão editorial em até 3000 caracteres.' using errcode = '22023';
  end if;
  select * into strict application from public.artist_applications where user_id = p_user_id for update;
  if p_expected_updated_at is not null and p_expected_updated_at is distinct from application.updated_at then
    raise exception 'A solicitação mudou. Reabra a avaliação.' using errcode = '22023';
  end if;
  artist_identifier := application.artist_id;

  if p_decision = 'suspended' or application.status = 'suspended' then
    if editorial_role <> 'admin' then raise exception 'Acesso administrativo necessário.' using errcode = '42501'; end if;
    if (p_decision = 'suspended' and application.status <> 'approved') or
       (application.status = 'suspended' and p_decision <> 'approved') then
      raise exception 'Transição de conta inválida.' using errcode = '22023';
    end if;
    update public.artist_applications set status = p_decision, review_note = note, reviewed_by = actor,
      reviewed_at = clock_timestamp(), updated_at = clock_timestamp()
    where user_id = p_user_id;
  elsif application.status = 'approved' then
    if application.profile_review_status is distinct from 'pending' or p_legacy_artist_id is not null then
      raise exception 'Nenhuma revisão de perfil pendente.' using errcode = '22023';
    end if;
    if p_decision = 'approved' then
      proposed := application.pending_profile;
      if proposed->>'portrait_path' is distinct from application.profile->>'portrait_path'
        and proposed->>'portrait_path' is not null
        and (p_actor_id is null or not private.valid_promoted_artist_media(p_portrait_url, 'artist-portraits')) then
        raise exception 'A nova fotografia precisa ser processada antes da aprovação.' using errcode = '22023';
      end if;
      perform private.apply_artist_public_profile(artist_identifier, proposed, true, p_portrait_url);
    end if;
    update public.artist_applications set
      profile = coalesce(proposed, profile), pending_profile = case when proposed is null then pending_profile end,
      profile_review_status = case when proposed is null then p_decision end, review_note = note,
      reviewed_by = actor, reviewed_at = clock_timestamp(), updated_at = clock_timestamp()
    where user_id = p_user_id;
  elsif application.status = 'pending' then
    if p_decision = 'approved' then
      if p_legacy_artist_id is not null then
        if editorial_role <> 'admin' or not coalesce(p_identity_verified, false) or note is null then
          raise exception 'A vinculação exige verificação de identidade e decisão administrativa registrada.' using errcode = '42501';
        end if;
        select id into strict artist_identifier from public.artisans where id = p_legacy_artist_id for update;
        if exists (select 1 from public.artist_applications where artist_id = artist_identifier) then
          raise exception 'O perfil já está vinculado a uma conta.' using errcode = '22023';
        end if;
        proposed := private.artist_profile_snapshot(artist_identifier);
      else
        proposed := application.profile;
        if proposed->>'legacy_reference' is not null then
          raise exception 'Verifique o perfil antigo indicado antes de aprovar.' using errcode = '22023';
        end if;
        if proposed->>'portrait_path' is not null
          and (p_actor_id is null or not private.valid_promoted_artist_media(p_portrait_url, 'artist-portraits')) then
          raise exception 'A fotografia precisa ser processada antes da aprovação.' using errcode = '22023';
        end if;
        source_category := (proposed->'category_ids'->>0)::uuid;
        select name into strict source_label from public.categories where id = source_category;
        artist_identifier := gen_random_uuid();
        insert into public.artisans(id, slug, name, craft, craft_category_id, city, bio, status, published_at)
        values (artist_identifier, 'artista-' || artist_identifier, proposed->>'name', source_label, source_category,
          proposed->>'city', proposed->>'bio', 'published', clock_timestamp());
        perform private.apply_artist_public_profile(artist_identifier, proposed, true, p_portrait_url);
      end if;
    end if;
    update public.artist_applications set artist_id = artist_identifier, profile = coalesce(proposed, profile),
      status = p_decision, review_note = note, reviewed_by = actor, reviewed_at = clock_timestamp(), updated_at = clock_timestamp()
    where user_id = p_user_id;
  else
    raise exception 'Nenhuma solicitação pendente para esta conta.' using errcode = '22023';
  end if;

  insert into public.moderation_events(actor_id, action, details)
  values (actor, 'artist_account_' || p_decision, jsonb_build_object('user_id', p_user_id,
    'artist_id', artist_identifier, 'linked_legacy', p_legacy_artist_id is not null));
  return artist_identifier;
end
$$;

create function private.require_approved_artist()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid;
begin
  select artist_id into artist_identifier from public.artist_applications
  where user_id = private.verified_artist_user() and status = 'approved' for share;
  if not found then raise exception 'A conta precisa ser aprovada pela curadoria.' using errcode = '42501'; end if;
  return artist_identifier;
end
$$;

-- Mutations made by the private media processor carry an authoritative actor ID.
create function private.artist_editor_role(p_actor_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  editor_role text;
begin
  if p_actor_id is not null then
    if auth.jwt()->>'role' is distinct from 'service_role' then
      raise exception 'Acesso editorial necessário.' using errcode = '42501';
    end if;
    select raw_app_meta_data->>'role' into editor_role from auth.users
    where id = p_actor_id and email_confirmed_at is not null;
  elsif auth.uid() is not null then
    editor_role := auth.jwt()->'app_metadata'->>'role';
  end if;
  if editor_role is null or editor_role not in ('editor', 'admin') then
    raise exception 'Acesso editorial necessário.' using errcode = '42501';
  end if;
  return editor_role;
end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('artist-review-media', 'artist-review-media', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.valid_artist_media_path(p_path text, p_user_id uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    split_part(p_path, '/', 1) = p_user_id::text and
    p_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$',
    false
  )
$$;

create function public.can_upload_artist_media(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.valid_artist_media_path(p_path, auth.uid())
    and exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null)
    and not exists (select 1 from public.artist_applications where user_id = auth.uid() and status = 'suspended')
    and (
      select count(*) from storage.objects
      where bucket_id = 'artist-review-media' and name like (auth.uid()::text || '/%')
    ) < 120
$$;
revoke all on function public.can_upload_artist_media(text) from public, anon;
grant execute on function public.can_upload_artist_media(text) to authenticated;

create policy read_own_artist_review_media on storage.objects for select to authenticated
  using (bucket_id = 'artist-review-media'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_inovart_editor())));
create policy upload_own_artist_review_media on storage.objects for insert to authenticated
  with check (bucket_id = 'artist-review-media' and public.can_upload_artist_media(name));

create function private.artist_text_list(p_list jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  values_list text[];
begin
  if p_list is null or p_list = 'null'::jsonb then return '{}'::text[]; end if;
  if jsonb_typeof(p_list) <> 'array' or jsonb_array_length(p_list) > 15 or exists (
    select 1 from jsonb_array_elements(p_list) as item(value)
    where jsonb_typeof(value) <> 'string' or char_length(trim(value #>> '{}')) not between 1 and 80
  ) then raise exception 'Use até quinze termos com até 80 caracteres.' using errcode = '22023'; end if;
  values_list := array(select trim(value) from jsonb_array_elements_text(p_list) as item(value));
  return values_list;
end
$$;

create function private.artist_profile_values(p_profile jsonb, p_user_id uuid, p_require_fields boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  artist_name text := trim(coalesce(p_profile->>'name', ''));
  biography text := trim(coalesce(p_profile->>'bio', ''));
  city_name text := nullif(trim(p_profile->>'city'), '');
  portrait text := nullif(p_profile->>'portrait_path', '');
  contact_email text := nullif(trim(p_profile->>'email'), '');
  contact_phone text := nullif(trim(p_profile->>'phone'), '');
  instagram_name text := nullif(trim(p_profile->>'instagram'), '');
  whatsapp_number text := nullif(regexp_replace(coalesce(p_profile->>'whatsapp', ''), '[^0-9]', '', 'g'), '');
  website text := nullif(trim(p_profile->>'website_url'), '');
  categories uuid[];
begin
  if jsonb_typeof(p_profile) is distinct from 'object' then raise exception 'Perfil inválido.' using errcode = '22023'; end if;
  if char_length(artist_name) > 120 or char_length(biography) > 3000 or char_length(city_name) > 120
      or char_length(p_profile->>'legacy_reference') > 250 or char_length(contact_email) > 254
      or char_length(contact_phone) > 35 or char_length(instagram_name) > 100 then
    raise exception 'Confira os limites dos campos do perfil.' using errcode = '22023';
  end if;
  if p_require_fields and (char_length(artist_name) < 2 or char_length(biography) < 40) then
    raise exception 'Informe nome artístico e uma biografia com pelo menos 40 caracteres.' using errcode = '22023';
  end if;
  if contact_email is not null and contact_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Informe um e-mail de contato válido.' using errcode = '22023';
  end if;
  if whatsapp_number is not null and (
    p_profile->>'whatsapp' !~ '^\+?[0-9[:space:]().-]+$' or whatsapp_number !~ '^[1-9][0-9]{7,14}$'
  ) then raise exception 'Informe um número de WhatsApp com DDI e DDD.' using errcode = '22023'; end if;
  if website is not null and (
    char_length(website) > 500 or website !~* '^https://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$'
    or position(chr(92) in website) <> 0
  ) then raise exception 'Informe um site com endereço HTTPS válido.' using errcode = '22023'; end if;
  if portrait is not null and (
    not private.valid_artist_media_path(portrait, p_user_id) or not exists (
      select 1 from storage.objects where bucket_id = 'artist-review-media' and name = portrait
    )
  ) then raise exception 'A fotografia não pertence a esta conta ou não foi enviada.' using errcode = '22023'; end if;
  categories := private.artistic_ids(p_profile->'category_ids', p_require_fields);
  return jsonb_build_object(
    'name', artist_name, 'bio', biography, 'city', city_name, 'category_ids', categories,
    'portrait_path', portrait, 'legacy_reference', nullif(trim(p_profile->>'legacy_reference'), ''),
    'email', contact_email, 'phone', contact_phone, 'instagram', instagram_name, 'whatsapp', whatsapp_number,
    'website_url', website, 'public_email', coalesce(p_profile->'public_email' = 'true'::jsonb, false),
    'public_phone', coalesce(p_profile->'public_phone' = 'true'::jsonb, false),
    'public_instagram', coalesce(p_profile->'public_instagram' = 'true'::jsonb, false),
    'public_whatsapp', coalesce(p_profile->'public_whatsapp' = 'true'::jsonb, false),
    'public_website', coalesce(p_profile->'public_website' = 'true'::jsonb, false)
  );
end
$$;

create function private.apply_artist_public_profile(p_artist_id uuid, p_profile jsonb, p_update_identity boolean, p_portrait_url text)
returns void language plpgsql set search_path = '' as $$
declare
  ids uuid[] := private.artistic_ids(p_profile->'category_ids', true);
  category_name text;
begin
  select name into strict category_name from public.categories where id = ids[1];
  update public.artisans set
    name = case when p_update_identity then p_profile->>'name' else name end,
    portrait_url = coalesce(p_portrait_url, portrait_url),
    bio = p_profile->>'bio', city = p_profile->>'city', craft = category_name, craft_category_id = ids[1]
  where id = p_artist_id;
  delete from public.artisan_categories where artisan_id = p_artist_id;
  insert into public.artisan_categories(artisan_id, category_id) select p_artist_id, unnest(ids);
  insert into public.artisan_contacts (
    artisan_id, email, phone, instagram, website_url, whatsapp,
    public_email, public_phone, public_instagram, public_website, public_whatsapp
  ) values (
    p_artist_id, p_profile->>'email', p_profile->>'phone', p_profile->>'instagram',
    p_profile->>'website_url', p_profile->>'whatsapp',
    (p_profile->>'public_email')::boolean, (p_profile->>'public_phone')::boolean, (p_profile->>'public_instagram')::boolean,
    (p_profile->>'public_website')::boolean, (p_profile->>'public_whatsapp')::boolean
  ) on conflict (artisan_id) do update set
    email = excluded.email, phone = excluded.phone, instagram = excluded.instagram,
    website_url = excluded.website_url, whatsapp = excluded.whatsapp,
    public_email = excluded.public_email, public_phone = excluded.public_phone, public_instagram = excluded.public_instagram,
    public_website = excluded.public_website, public_whatsapp = excluded.public_whatsapp;
end
$$;

create function public.artist_save_profile(p_profile jsonb, p_submit boolean default false)
returns public.artist_applications language plpgsql security definer set search_path = '' as $$
declare
  user_identifier uuid := private.verified_artist_user();
  saved public.artist_applications;
  profile_values jsonb;
  draft_state text;
  identity_change boolean;
begin
  insert into public.artist_applications(user_id) values (user_identifier) on conflict do nothing;
  select * into strict saved from public.artist_applications where user_id = user_identifier for update;
  if saved.status = 'suspended' then
    raise exception 'A conta está suspensa.' using errcode = '42501';
  end if;
  if saved.status = 'pending' then
    raise exception 'A solicitação já está em avaliação.' using errcode = '22023';
  end if;
  profile_values := private.artist_profile_values(p_profile, user_identifier, p_submit is true);
  if saved.status <> 'approved' then
    update public.artist_applications set
      profile = profile_values,
      status = case when p_submit then 'pending' when status = 'changes_requested' then status else 'draft' end,
      updated_at = clock_timestamp()
    where user_id = user_identifier returning * into saved;
  else
    identity_change := profile_values->>'name' is distinct from saved.profile->>'name'
      or (profile_values->>'portrait_path' is not null and
        profile_values->>'portrait_path' is distinct from saved.profile->>'portrait_path');
    if p_submit then
      perform private.apply_artist_public_profile(saved.artist_id, profile_values, false, null);
      draft_state := case when identity_change then 'pending' end;
    else
      draft_state := 'draft';
    end if;
    update public.artist_applications set
      profile = case when p_submit then profile_values || jsonb_build_object(
        'name', saved.profile->'name', 'portrait_path', saved.profile->'portrait_path'
      ) else profile end,
      pending_profile = case when draft_state is not null then profile_values end,
      profile_review_status = draft_state, updated_at = clock_timestamp()
    where user_id = user_identifier returning * into saved;
  end if;
  if p_submit then
    insert into public.moderation_events(actor_id, action, details)
    values (user_identifier, 'artist_profile_submitted',
      jsonb_build_object('user_id', user_identifier, 'artist_id', saved.artist_id));
  end if;
  return saved;
end
$$;

create function public.artist_owned_works()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
  entries jsonb;
begin
  select coalesce(jsonb_agg(item order by updated_at desc), '[]'::jsonb) into entries
  from (
    select w.updated_at, jsonb_build_object(
      'id', w.id, 'slug', w.slug, 'title', w.title, 'description', w.description,
      'materials', w.materials, 'tools', w.tools, 'styles', w.styles, 'genres', w.genres,
      'year', w.year, 'cover_url', w.cover_url, 'status', w.status, 'price_cents', w.price_cents,
      'shipping_details', w.shipping_details, 'availability', w.availability,
      'category_ids', array(select c.category_id from public.work_categories c where c.work_id = w.id),
      'media', coalesce((
        select jsonb_agg(jsonb_build_object('url', m.url, 'alt_text', m.alt_text) order by m.position)
        from public.work_media m where m.work_id = w.id
      ), '[]'::jsonb), 'updated_at', w.updated_at
    ) as item
    from public.works w where w.artisan_id = artist_identifier and w.deleted_at is null
  ) owned;
  return entries;
end
$$;

create function private.artist_work_values(
  p_values jsonb, p_user_id uuid, p_require_fields boolean, p_has_public_image boolean
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  title_value text := trim(coalesce(p_values->>'title', ''));
  description_value text := trim(coalesce(p_values->>'description', ''));
  images_value jsonb := coalesce(nullif(p_values->'image_paths', 'null'::jsonb), '[]'::jsonb);
  categories uuid[];
  images text[];
  price integer := (p_values->>'price_cents')::integer;
  creation_year smallint := (p_values->>'year')::smallint;
  state text := coalesce(p_values->>'availability', 'available');
  shipping text := nullif(trim(p_values->>'shipping_details'), '');
  declaration boolean := coalesce(p_values->'authorship_confirmed' = 'true'::jsonb, false);
begin
  if jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Obra inválida.' using errcode = '22023'; end if;
  if char_length(title_value) > 160 or char_length(description_value) > 2000
    or char_length(shipping) > 500 or price not between 0 and 999999999 or creation_year not between 1900 and 2100
    or state not in ('available', 'unavailable', 'sold') then
    raise exception 'Confira os limites dos campos da obra.' using errcode = '22023';
  end if;
  if jsonb_typeof(images_value) <> 'array' or jsonb_array_length(images_value) > 5 then
    raise exception 'Adicione até cinco imagens da obra.' using errcode = '22023';
  end if;
  images := array(select value from jsonb_array_elements_text(images_value));
  if exists (
    select 1 from unnest(images) path
    where not private.valid_artist_media_path(path, p_user_id) or not exists (
      select 1 from storage.objects where bucket_id = 'artist-review-media' and name = path
    )
  ) or cardinality(images) <> (select count(distinct path) from unnest(images) path) then
    raise exception 'Confira as imagens enviadas por esta conta.' using errcode = '22023';
  end if;
  if p_require_fields then
    if char_length(title_value) < 2 or char_length(description_value) < 10 then
      raise exception 'Informe título e descrição com pelo menos 10 caracteres.' using errcode = '22023';
    end if;
    if not p_has_public_image and cardinality(images) = 0 then
      raise exception 'Adicione pelo menos uma imagem da obra.' using errcode = '22023';
    end if;
    if not declaration then
      raise exception 'Aceite a declaração de autoria humana e ausência de IA.' using errcode = '22023';
    end if;
  end if;
  categories := private.artistic_ids(p_values->'category_ids', p_require_fields);
  return jsonb_build_object('title', title_value, 'description', description_value, 'category_ids', categories,
    'materials', private.artist_text_list(p_values->'materials'), 'tools', private.artist_text_list(p_values->'tools'),
    'styles', private.artist_text_list(p_values->'styles'), 'genres', private.artist_text_list(p_values->'genres'),
    'image_paths', images, 'price_cents', price, 'year', creation_year, 'availability', state,
    'shipping_details', shipping, 'authorship_confirmed', declaration,
    'authorship_policy_version', case when p_require_fields and declaration then '2026-12-03' end
  );
end
$$;

create function public.artist_save_work(p_id uuid default null, p_work_id uuid default null, p_values jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
  revision public.artist_work_revisions;
  target_work uuid := p_work_id;
  values_data jsonb;
begin
  if p_id is not null then
    select work_id into target_work from public.artist_work_revisions where id = p_id and artist_id = artist_identifier;
    if not found or (p_work_id is not null and p_work_id is distinct from target_work) then
      raise exception 'Revisão indisponível para esta conta.' using errcode = '42501';
    end if;
  end if;
  if target_work is not null then
    perform 1 from public.works where id = target_work and artisan_id = artist_identifier and deleted_at is null for share;
    if not found then raise exception 'Obra indisponível para esta conta.' using errcode = '42501'; end if;
  end if;
  values_data := private.artist_work_values(p_values, auth.uid(), false, false);
  if p_id is null then
    insert into public.artist_work_revisions(artist_id, work_id, content)
    values (artist_identifier, target_work, values_data) returning * into revision;
  else
    update public.artist_work_revisions set content = values_data, updated_at = clock_timestamp(),
      status = case when status = 'rejected' then 'draft' else status end
    where id = p_id and artist_id = artist_identifier and status in ('draft', 'changes_requested', 'rejected')
    returning * into revision;
    if not found then raise exception 'Esta revisão não está disponível para edição.' using errcode = '22023'; end if;
  end if;
  return revision.id;
end
$$;

create function public.artist_submit_work(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
  revision public.artist_work_revisions;
  target_work uuid;
  public_image boolean := false;
  values_data jsonb;
begin
  select work_id into target_work from public.artist_work_revisions where id = p_id and artist_id = artist_identifier;
  if not found then raise exception 'Revisão indisponível para esta conta.' using errcode = '42501'; end if;
  if target_work is not null then
    select cover_url is not null into public_image from public.works
    where id = target_work and artisan_id = artist_identifier and deleted_at is null for share;
    if not found then raise exception 'Obra indisponível para esta conta.' using errcode = '42501'; end if;
  end if;
  select * into strict revision from public.artist_work_revisions where id = p_id and artist_id = artist_identifier for update;
  if revision.status = 'pending' then return revision.id; end if;
  if revision.status not in ('draft', 'changes_requested', 'rejected') then
    raise exception 'Não é possível enviar esta revisão.' using errcode = '22023';
  end if;
  values_data := private.artist_work_values(revision.content, auth.uid(), true, public_image);
  update public.artist_work_revisions set content = values_data, status = 'pending', updated_at = clock_timestamp()
  where id = revision.id;
  insert into public.moderation_events(actor_id, action, details)
  values (auth.uid(), 'artist_work_submitted', jsonb_build_object('revision_id', revision.id, 'work_id', revision.work_id));
  return revision.id;
end
$$;

create function public.artist_update_work_commerce(p_work_id uuid, p_price_cents integer, p_availability text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
  entry public.works;
begin
  if p_price_cents not between 0 and 999999999 or p_availability is null
    or p_availability not in ('available', 'unavailable', 'sold') then
    raise exception 'Informe preço e disponibilidade válidos.' using errcode = '22023';
  end if;
  select * into entry from public.works where id = p_work_id and artisan_id = artist_identifier and deleted_at is null for update;
  if not found then raise exception 'Obra indisponível para esta conta.' using errcode = '42501'; end if;
  if entry.price_cents is distinct from p_price_cents or entry.availability is distinct from p_availability then
    update public.works set price_cents = p_price_cents, availability = p_availability where id = p_work_id;
    insert into public.moderation_events(actor_id, action, details)
    values (auth.uid(), 'artist_work_commerce_updated', jsonb_build_object('work_id', p_work_id,
      'previous_price_cents', entry.price_cents, 'price_cents', p_price_cents,
      'previous_availability', entry.availability, 'availability', p_availability));
  end if;
  return p_work_id;
end
$$;

create function public.artist_withdraw_work(p_work_id uuid, p_action text, p_confirmed boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
begin
  if p_action is null or p_action not in ('archived', 'deleted') or p_confirmed is distinct from true then
    raise exception 'Confirme a retirada da publicação.' using errcode = '22023';
  end if;
  perform 1 from public.works where id = p_work_id and artisan_id = artist_identifier and deleted_at is null for update;
  if not found then raise exception 'Obra indisponível para esta conta.' using errcode = '42501'; end if;

  update public.works set status = 'archived', cover_url = null,
    deleted_at = case when p_action = 'deleted' then clock_timestamp() end,
    availability = case when p_action = 'deleted' then 'unavailable' else availability end,
    price_cents = case when p_action = 'deleted' then null else price_cents end,
    shipping_details = case when p_action = 'deleted' then null else shipping_details end,
    year = case when p_action = 'deleted' then null else year end,
    title = case when p_action = 'deleted' then 'Obra retirada' else title end,
    description = case when p_action = 'deleted' then '' else description end,
    materials = case when p_action = 'deleted' then '{}' else materials end,
    tools = case when p_action = 'deleted' then '{}' else tools end,
    styles = case when p_action = 'deleted' then '{}' else styles end,
    genres = case when p_action = 'deleted' then '{}' else genres end
  where id = p_work_id;
  delete from public.work_media where work_id = p_work_id;
  if p_action = 'deleted' then delete from public.work_categories where work_id = p_work_id; end if;
  update public.artist_work_revisions set status = 'archived', updated_at = clock_timestamp(),
    content = case when p_action = 'deleted' then '{}'::jsonb else content end,
    review_note = case when p_action = 'deleted' then null else review_note end
  where work_id = p_work_id
    and (p_action = 'deleted' or status in ('draft', 'pending', 'changes_requested', 'approved'));
  insert into public.moderation_events(actor_id, action, details)
  values (auth.uid(), 'artist_work_' || p_action, jsonb_build_object('work_id', p_work_id));
  return p_work_id;
end
$$;

create function public.artist_discard_work_revision(p_id uuid, p_confirmed boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  artist_identifier uuid := private.require_approved_artist();
begin
  if p_confirmed is distinct from true then raise exception 'Confirme o descarte da revisão.' using errcode = '22023'; end if;
  update public.artist_work_revisions set status = 'archived', content = '{}'::jsonb, review_note = null,
    updated_at = clock_timestamp()
  where id = p_id and artist_id = artist_identifier and status in ('draft', 'pending', 'changes_requested', 'approved', 'rejected');
  if not found then raise exception 'Revisão indisponível para esta conta.' using errcode = '42501'; end if;
  insert into public.moderation_events(actor_id, action, details)
  values (auth.uid(), 'artist_work_revision_discarded', jsonb_build_object('revision_id', p_id));
  return p_id;
end
$$;

create function public.editorial_review_work(
  p_id uuid, p_decision text, p_note text default '', p_media jsonb default null, p_actor_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  editorial_role text := private.artist_editor_role(p_actor_id);
  actor uuid := coalesce(p_actor_id, auth.uid());
  revision public.artist_work_revisions;
  artist_account public.artist_applications;
  target_work public.works;
  published_id uuid;
  note text := nullif(trim(p_note), '');
  required_media_count integer;
  cover text;
  categories uuid[];
  item jsonb;
begin
  if p_decision is null or p_decision not in ('approved', 'changes_requested', 'rejected', 'published', 'archived') then
    raise exception 'Decisão editorial inválida.' using errcode = '22023';
  end if;
  if char_length(note) > 3000 or (note is null and p_decision in ('changes_requested', 'rejected', 'archived')) then
    raise exception 'Descreva a decisão editorial em até 3000 caracteres.' using errcode = '22023';
  end if;
  select * into strict revision from public.artist_work_revisions where id = p_id;
  select * into strict artist_account from public.artist_applications where artist_id = revision.artist_id for share;
  if artist_account.user_id = actor then
    raise exception 'A revisão exige outra pessoa da equipe editorial.' using errcode = '42501';
  end if;
  if revision.work_id is not null then
    select * into strict target_work from public.works
    where id = revision.work_id and artisan_id = revision.artist_id for update;
    if target_work.deleted_at is not null then raise exception 'O artista retirou esta obra.' using errcode = '22023'; end if;
  end if;
  select * into strict revision from public.artist_work_revisions where id = p_id for update;
  if p_decision in ('approved', 'published') and artist_account.status <> 'approved' then
    raise exception 'A conta do artista precisa estar aprovada.' using errcode = '22023';
  end if;
  if p_decision in ('approved', 'changes_requested', 'rejected') and revision.status <> 'pending' then
    raise exception 'Esta revisão não está aguardando avaliação.' using errcode = '22023';
  end if;
  if p_decision = 'published' then
    if revision.status <> 'approved' or revision.content->>'authorship_policy_version' is distinct from '2026-12-03'
      or revision.content->>'authorship_confirmed' is distinct from 'true' then
      raise exception 'Aprove uma declaração de autoria atual antes de publicar.' using errcode = '22023';
    end if;
    perform 1 from public.artisans where id = revision.artist_id and status = 'published' for share;
    if not found then raise exception 'O perfil do artista precisa estar público.' using errcode = '22023'; end if;

    required_media_count := jsonb_array_length(revision.content->'image_paths');
    if required_media_count > 0 then
      if p_actor_id is null or jsonb_typeof(p_media) is distinct from 'array' or jsonb_array_length(p_media) <> required_media_count then
        raise exception 'Processe todas as imagens da obra antes de publicar.' using errcode = '22023';
      end if;
      for item in select value from jsonb_array_elements(p_media) loop
        if not private.valid_promoted_artist_media(item->>'url', 'artist-works') then
          raise exception 'O processamento da imagem não foi concluído.' using errcode = '22023';
        end if;
      end loop;
      if (select count(distinct value->>'url') from jsonb_array_elements(p_media)) <> required_media_count then
        raise exception 'Informe uma URL distinta por imagem processada.' using errcode = '22023';
      end if;
      cover := p_media->0->>'url';
    else
      cover := target_work.cover_url;
    end if;
    if cover is null then raise exception 'A obra precisa de uma imagem para publicação.' using errcode = '22023'; end if;

    categories := private.artistic_ids(revision.content->'category_ids', true);
    if revision.work_id is null then
      published_id := gen_random_uuid();
      insert into public.works(
        id, artisan_id, slug, title, description, materials, tools, styles, genres, year, price_cents, shipping_details,
        availability, cover_url, status, published_at, authorship_review_required, authorship_reviewed_at, authorship_policy_version
      ) values (
        published_id, revision.artist_id, 'obra-' || published_id, revision.content->>'title', revision.content->>'description',
        private.artist_text_list(revision.content->'materials'), private.artist_text_list(revision.content->'tools'),
        private.artist_text_list(revision.content->'styles'), private.artist_text_list(revision.content->'genres'),
        (revision.content->>'year')::smallint, (revision.content->>'price_cents')::integer, revision.content->>'shipping_details',
        revision.content->>'availability', cover, 'published', clock_timestamp(), true, revision.reviewed_at, '2026-12-03'
      );
    else
      published_id := revision.work_id;
      update public.works set
        title = revision.content->>'title', description = revision.content->>'description',
        materials = private.artist_text_list(revision.content->'materials'), tools = private.artist_text_list(revision.content->'tools'),
        styles = private.artist_text_list(revision.content->'styles'), genres = private.artist_text_list(revision.content->'genres'),
        year = (revision.content->>'year')::smallint, shipping_details = revision.content->>'shipping_details',
        cover_url = cover, status = 'published', published_at = clock_timestamp(),
        authorship_review_required = true, authorship_reviewed_at = revision.reviewed_at, authorship_policy_version = '2026-12-03'
      where id = published_id;
    end if;
    delete from public.work_categories where work_id = published_id;
    insert into public.work_categories(work_id, category_id) select published_id, unnest(categories);
    if required_media_count > 0 then
      delete from public.work_media where work_id = published_id;
      insert into public.work_media(work_id, url, alt_text, position)
      select published_id, image.value->>'url', revision.content->>'title' || ', imagem ' || image.ordinality,
        (image.ordinality - 1)::smallint
      from jsonb_array_elements(p_media) with ordinality as image(value, ordinality);
    end if;
  elsif p_decision = 'archived' then
    if revision.status = 'archived' then return revision.work_id; end if;
    if revision.work_id is not null then
      update public.works set status = 'archived', cover_url = null where id = revision.work_id;
      delete from public.work_media where work_id = revision.work_id;
      update public.artist_work_revisions set status = 'archived', updated_at = clock_timestamp()
      where work_id = revision.work_id and id <> p_id and status in ('draft', 'pending', 'changes_requested', 'approved');
    end if;
  end if;
  update public.artist_work_revisions set status = p_decision, work_id = coalesce(published_id, work_id),
    review_note = coalesce(note, review_note),
    reviewed_by = case when p_decision = 'published' then reviewed_by else actor end,
    reviewed_at = case when p_decision = 'published' then reviewed_at else clock_timestamp() end,
    published_at = case when p_decision = 'published' then clock_timestamp() else published_at end,
    updated_at = clock_timestamp()
  where id = p_id;
  insert into public.moderation_events(actor_id, action, details)
  values (actor, 'artist_work_review_' || p_decision,
    jsonb_build_object('revision_id', revision.id, 'work_id', coalesce(published_id, revision.work_id)));
  return coalesce(published_id, revision.work_id);
end
$$;

revoke all on function
  private.verified_artist_user(), private.require_approved_artist(), private.artist_editor_role(uuid),
  private.valid_artist_media_path(text, uuid), private.artist_text_list(jsonb),
  private.artist_profile_values(jsonb, uuid, boolean), private.apply_artist_public_profile(uuid, jsonb, boolean, text),
  private.artist_profile_snapshot(uuid), private.valid_promoted_artist_media(text, text),
  private.artist_work_values(jsonb, uuid, boolean, boolean)
from public, anon, authenticated, service_role;

revoke all on function
  public.artist_save_profile(jsonb, boolean), public.artist_owned_works(), public.artist_save_work(uuid, uuid, jsonb),
  public.artist_submit_work(uuid), public.artist_update_work_commerce(uuid, integer, text),
  public.artist_withdraw_work(uuid, text, boolean), public.artist_discard_work_revision(uuid, boolean),
  public.editorial_review_artist(uuid, text, text, uuid, boolean, text, uuid, timestamptz),
  public.editorial_review_work(uuid, text, text, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function
  public.artist_save_profile(jsonb, boolean), public.artist_owned_works(), public.artist_save_work(uuid, uuid, jsonb),
  public.artist_submit_work(uuid), public.artist_update_work_commerce(uuid, integer, text),
  public.artist_withdraw_work(uuid, text, boolean), public.artist_discard_work_revision(uuid, boolean)
to authenticated;
grant execute on function
  public.editorial_review_artist(uuid, text, text, uuid, boolean, text, uuid, timestamptz),
  public.editorial_review_work(uuid, text, text, jsonb, uuid)
to authenticated, service_role;
