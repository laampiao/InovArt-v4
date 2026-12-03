-- Keep historical submissions and published works with an unspecified authorship declaration.
alter table public.submission_works
  add column authorship text,
  add column assistance_notes text,
  add column authorship_policy_version text,
  add constraint submitted_work_authorship_check check (
    (authorship is null and authorship_policy_version is null and assistance_notes is null)
    or (
      authorship is not null and authorship_policy_version is not null
      and authorship in ('human_original', 'human_assisted')
      and (
        (authorship = 'human_original' and assistance_notes is null)
        or (authorship = 'human_assisted' and coalesce(char_length(assistance_notes), 0) between 10 and 1500)
      )
    )
  );

alter table public.works
  add column authorship_review_required boolean not null default false,
  add column authorship_reviewed_at timestamptz,
  add column authorship_policy_version text,
  add constraint published_work_authorship_check check (
    status <> 'published' or not authorship_review_required or authorship_reviewed_at is not null
  );
alter table public.works alter column authorship_review_required set default true;

create function private.artistic_ids(p_ids jsonb, p_require_current boolean)
returns uuid[]
language plpgsql security definer
set search_path = ''
as $$
declare
  ids uuid[];
  matched_count integer;
begin
  ids := array(select entry::uuid from jsonb_array_elements_text(p_ids) entry);
  if cardinality(ids) > 20 or (p_require_current and cardinality(ids) = 0) then
    raise exception 'Invalid classification selection';
  end if;
  perform id from public.categories
  where id = any(ids) and (not p_require_current or kind <> 'legacy')
  order by id for share;
  get diagnostics matched_count = row_count;
  if matched_count <> cardinality(ids) then raise exception 'Invalid classification selection'; end if;
  return ids;
end;
$$;
revoke all on function private.artistic_ids(jsonb, boolean) from public;
grant execute on function private.artistic_ids(jsonb, boolean) to service_role;
grant select on public.categories to service_role;

create or replace function public.save_submission(p_id uuid, p_data jsonb, p_portrait text, p_works jsonb)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  work_data jsonb;
  ids uuid[];
  primary_name text;
  policy_version text := p_data->>'authorship_policy_version';
  historical boolean := policy_version is null;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then raise exception 'Forbidden'; end if;
  if jsonb_typeof(p_works) is distinct from 'array' or jsonb_array_length(p_works) not between 1 and 3 then
    raise exception 'Invalid works';
  end if;
  if not historical and policy_version <> '2026-12-02' then raise exception 'Unknown authorship policy'; end if;

  ids := private.artistic_ids(
    case when historical then jsonb_build_array(p_data->>'craft_category_id') else p_data->'category_ids' end,
    not historical
  );
  select name into strict primary_name from public.categories where id = ids[1];

  insert into public.artisan_submissions(
    id, name, craft, craft_category_id, category_ids, city, bio,
    email, phone, instagram, website_url, whatsapp, portrait_path, consent,
    public_email, public_phone, public_instagram, public_website, public_whatsapp
  ) values (
    p_id, p_data->>'name', primary_name, ids[1], ids, nullif(trim(p_data->>'city'), ''), p_data->>'bio',
    p_data->>'email', p_data->>'phone', p_data->>'instagram',
    nullif(p_data->>'website_url', ''), nullif(p_data->>'whatsapp', ''), p_portrait,
    (p_data->>'consent')::boolean,
    coalesce((p_data->>'public_email')::boolean, false), coalesce((p_data->>'public_phone')::boolean, false),
    coalesce((p_data->>'public_instagram')::boolean, false), coalesce((p_data->>'public_website')::boolean, false),
    coalesce((p_data->>'public_whatsapp')::boolean, false)
  );

  for work_data in select * from jsonb_array_elements(p_works) loop
    if not historical and coalesce(work_data->>'authorship', '') not in ('human_original', 'human_assisted') then
      raise exception 'Invalid authorship declaration';
    end if;
    insert into public.submission_works(
      submission_id, title, description, materials, image_paths, position, price_cents, shipping_details,
      category_ids, tools, styles, genres, authorship, authorship_policy_version, assistance_notes
    ) values (
      p_id, work_data->>'title', work_data->>'description',
      array(select jsonb_array_elements_text(work_data->'materials')),
      array(select jsonb_array_elements_text(work_data->'image_paths')),
      (work_data->>'position')::smallint, (work_data->>'price_cents')::integer, nullif(trim(work_data->>'shipping_details'), ''),
      private.artistic_ids(work_data->'category_ids', not historical),
      array(select jsonb_array_elements_text(work_data->'tools')),
      array(select jsonb_array_elements_text(work_data->'styles')),
      array(select jsonb_array_elements_text(work_data->'genres')),
      case when not historical then work_data->>'authorship' end,
      policy_version,
      case when not historical then nullif(trim(work_data->>'assistance_notes'), '') end
    );
  end loop;
  return p_id;
end;
$$;

-- Editors require access to source IDs here for idempotence. These IDs are not granted to client roles.
create or replace function public.review_submission(p_id uuid, p_status text, p_notes text default '')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  proposed public.artisan_submissions;
  proposed_work public.submission_works;
  artist_id uuid;
  catalog_work_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Forbidden'; end if;
  if p_status is null or p_status not in ('under_review', 'approved', 'rejected') then
    raise exception 'Invalid status';
  end if;

  select * into proposed from public.artisan_submissions where id = p_id for update;
  if not found then raise exception 'Submission not found'; end if;
  if proposed.status = 'approved' then
    if p_status <> 'approved' then raise exception 'Approved submission is final'; end if;
    select id into artist_id from public.artisans where source_submission_id = p_id;
    return artist_id;
  end if;

  if p_status = 'approved' then
    insert into public.artisans(slug, name, craft, craft_category_id, city, bio, status, source_submission_id)
    values(
      'artesao-' || p_id::text, proposed.name, proposed.craft, proposed.craft_category_id,
      proposed.city, proposed.bio, 'draft', proposed.id
    )
    on conflict(source_submission_id) do update set source_submission_id = excluded.source_submission_id
    returning id into artist_id;

    insert into public.artisan_categories(artisan_id, category_id)
    select artist_id, category_id
    from unnest(proposed.category_ids || array_remove(array[proposed.craft_category_id], null)) category_id
    join public.categories on id = category_id
    on conflict do nothing;

    insert into public.artisan_contacts(
      artisan_id, email, phone, instagram, website_url, whatsapp,
      public_email, public_phone, public_instagram, public_website, public_whatsapp
    ) values (
      artist_id, proposed.email, proposed.phone, proposed.instagram, proposed.website_url, proposed.whatsapp,
      proposed.public_email, proposed.public_phone, proposed.public_instagram, proposed.public_website, proposed.public_whatsapp
    ) on conflict(artisan_id) do nothing;

    for proposed_work in select * from public.submission_works where submission_id = p_id loop
      insert into public.works(
        artisan_id, slug, title, description, materials, price_cents, shipping_details,
        tools, styles, genres, status, source_work_id,
        authorship_review_required, authorship_reviewed_at, authorship_policy_version
      ) values (
        artist_id, 'trabalho-' || proposed_work.id::text, proposed_work.title, proposed_work.description,
        proposed_work.materials, proposed_work.price_cents, proposed_work.shipping_details,
        proposed_work.tools, proposed_work.styles, proposed_work.genres, 'draft', proposed_work.id,
        proposed_work.authorship is not null, now(), proposed_work.authorship_policy_version
      ) on conflict (source_work_id) do nothing returning id into catalog_work_id;
      if catalog_work_id is not null then
        insert into public.work_categories(work_id, category_id)
        select catalog_work_id, category_id
        from unnest(proposed_work.category_ids) category_id
        join public.categories on id = category_id
        on conflict do nothing;
      end if;
    end loop;
  end if;

  update public.artisan_submissions
  set status = p_status, reviewer_notes = left(p_notes, 3000), reviewed_by = auth.uid(),
      reviewed_at = now(), updated_at = now()
  where id = p_id;

  insert into public.moderation_events(submission_id, actor_id, action)
  values (p_id, auth.uid(), 'submission_' || p_status);
  return artist_id;
end;
$$;

create or replace function public.save_editorial_record(p_table text, p_id uuid, p_values jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  saved_id uuid := coalesce(p_id, gen_random_uuid());
  ids uuid[];
  primary_id uuid;
  primary_name text;
  contacts jsonb := p_values->'contacts';
  authorship_checked boolean := coalesce((p_values->>'confirm_authorship')::boolean, false);
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Forbidden'; end if;

  if p_table = 'artisans' then
    ids := private.artistic_ids(p_values->'category_ids', false);
    primary_id := coalesce(ids[1], (p_values->>'craft_category_id')::uuid);
    select name into primary_name from public.categories where id = primary_id;
    if primary_name is null and p_id is null then raise exception 'Select an artistic classification'; end if;

    insert into public.artisans(id, name, slug, craft, craft_category_id, bio, city, quote, featured)
    values (
      saved_id, p_values->>'name', p_values->>'slug', coalesce(primary_name, ''), primary_id, p_values->>'bio',
      nullif(trim(p_values->>'city'), ''), p_values->>'quote', coalesce((p_values->>'featured')::boolean, false)
    )
    on conflict(id) do update set
      name = excluded.name, slug = excluded.slug, craft = coalesce(nullif(excluded.craft, ''), public.artisans.craft),
      craft_category_id = excluded.craft_category_id, bio = excluded.bio,
      city = case when p_values ? 'city' then excluded.city else public.artisans.city end,
      quote = excluded.quote, featured = excluded.featured;

    delete from public.artisan_categories where artisan_id = saved_id;
    insert into public.artisan_categories(artisan_id, category_id)
    select saved_id, category_id from unnest(ids || array_remove(array[primary_id], null)) category_id
    on conflict do nothing;

    if contacts is not null then
      insert into public.artisan_contacts(
        artisan_id, email, phone, instagram, website_url, whatsapp,
        public_email, public_phone, public_instagram, public_website, public_whatsapp
      ) values (
        saved_id, nullif(trim(contacts->>'email'), ''), nullif(trim(contacts->>'phone'), ''),
        nullif(trim(contacts->>'instagram'), ''), nullif(contacts->>'website_url', ''), nullif(contacts->>'whatsapp', ''),
        coalesce((contacts->>'public_email')::boolean, false), coalesce((contacts->>'public_phone')::boolean, false),
        coalesce((contacts->>'public_instagram')::boolean, false), coalesce((contacts->>'public_website')::boolean, false),
        coalesce((contacts->>'public_whatsapp')::boolean, false)
      )
      on conflict(artisan_id) do update set
        email = excluded.email, phone = excluded.phone, instagram = excluded.instagram,
        website_url = excluded.website_url, whatsapp = excluded.whatsapp,
        public_email = excluded.public_email, public_phone = excluded.public_phone,
        public_instagram = excluded.public_instagram, public_website = excluded.public_website,
        public_whatsapp = excluded.public_whatsapp;
    end if;

  elsif p_table = 'works' then
    ids := private.artistic_ids(p_values->'category_ids', false);
    insert into public.works(
      id, title, slug, description, artisan_id, materials, year, price_cents, shipping_details,
      featured, tools, styles, genres, authorship_reviewed_at, authorship_policy_version
    ) values (
      saved_id, p_values->>'title', p_values->>'slug', p_values->>'description', (p_values->>'artisan_id')::uuid,
      array(select jsonb_array_elements_text(p_values->'materials')), (p_values->>'year')::smallint,
      (p_values->>'price_cents')::integer, nullif(trim(p_values->>'shipping_details'), ''),
      coalesce((p_values->>'featured')::boolean, false),
      array(select jsonb_array_elements_text(p_values->'tools')),
      array(select jsonb_array_elements_text(p_values->'styles')),
      array(select jsonb_array_elements_text(p_values->'genres')),
      case when authorship_checked then now() end,
      case when authorship_checked then '2026-12-02' end
    )
    on conflict(id) do update set
      title = excluded.title, slug = excluded.slug, description = excluded.description,
      artisan_id = excluded.artisan_id, materials = excluded.materials, year = excluded.year,
      price_cents = excluded.price_cents, shipping_details = excluded.shipping_details,
      featured = excluded.featured, tools = excluded.tools, styles = excluded.styles, genres = excluded.genres,
      authorship_reviewed_at = coalesce(excluded.authorship_reviewed_at, public.works.authorship_reviewed_at),
      authorship_policy_version = coalesce(excluded.authorship_policy_version, public.works.authorship_policy_version);

    delete from public.work_categories where work_id = saved_id;
    insert into public.work_categories(work_id, category_id)
    select saved_id, category_id from unnest(ids) category_id;

  elsif p_table = 'categories' then
    if p_id is null then
      insert into public.categories(id, name, slug, description, kind, parent_id, aliases)
      values (saved_id, p_values->>'name', p_values->>'slug', p_values->>'description',
        coalesce(p_values->>'kind', 'legacy'), (p_values->>'parent_id')::uuid,
        array(select jsonb_array_elements_text(p_values->'aliases')));
    else
      update public.categories set
        name = p_values->>'name', slug = p_values->>'slug', description = p_values->>'description',
        kind = coalesce(p_values->>'kind', kind),
        parent_id = case when p_values ? 'parent_id' then (p_values->>'parent_id')::uuid else parent_id end,
        aliases = case when p_values ? 'aliases' then array(select jsonb_array_elements_text(p_values->'aliases')) else aliases end
      where id = saved_id;
      if not found then raise exception 'Category not found'; end if;
    end if;
  else
    raise exception 'Invalid table';
  end if;

  insert into public.moderation_events(actor_id, action, details)
  values (auth.uid(), 'record_saved', jsonb_build_object('table', p_table, 'id', saved_id));
  return saved_id;
end;
$$;

create function private.protect_proposal_classification()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.artisan_submissions where category_ids @> array[old.id])
     or exists (select 1 from public.submission_works where category_ids @> array[old.id]) then
    raise exception 'Category is used by an editorial proposal' using errcode = '23503';
  end if;
  return old;
end;
$$;
revoke all on function private.protect_proposal_classification() from public;

create trigger preserve_proposal_classification before delete on public.categories
for each row execute function private.protect_proposal_classification();

create index artisan_submissions_categories_idx on public.artisan_submissions using gin(category_ids);
create index submission_works_categories_idx on public.submission_works using gin(category_ids);
