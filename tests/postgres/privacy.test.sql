insert into public.artisans(id, slug, name, craft, bio)
values ('33333333-0000-4000-8000-000000000001', 'perfil-privado-teste', 'Perfil privado', 'Desenho',
  'Perfil sintético ainda em rascunho para testar a proteção de dados.');
insert into public.works(id, artisan_id, slug, title, description, status, authorship_review_required)
values ('33333333-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000001',
  'obra-perfil-privado', 'Obra sintética', 'Obra de um perfil que ainda está em rascunho.', 'published', false);
insert into public.artisan_contacts(artisan_id, instagram, website_url, whatsapp)
values ('11111111-0000-4000-8000-000000000001', 'privado', 'https://example.test/artist', '5511999999999');
insert into public.artisan_contacts(artisan_id, website_url, public_website)
values ('33333333-0000-4000-8000-000000000001', 'https://example.test/draft', true);
insert into storage.objects(bucket_id, name)
values ('submission-media', 'test/private.webp');

do $$
begin
  if exists (select 1 from public.public_contact_channels where artisan_id = '11111111-0000-4000-8000-000000000001') then
    raise exception 'The new contact channels must be private by default';
  end if;
  begin
    update public.artisan_contacts set website_url = 'http://example.test/artist'
    where artisan_id = '11111111-0000-4000-8000-000000000001';
    raise exception 'The database accepted an insecure public website protocol';
  exception when check_violation then null;
  end;
  begin
    update public.artisan_contacts set whatsapp = '+00wrong'
    where artisan_id = '11111111-0000-4000-8000-000000000001';
    raise exception 'The database accepted an invalid WhatsApp number';
  exception when check_violation then null;
  end;
end
$$;

update public.artisan_contacts set public_website = true, public_whatsapp = true
where artisan_id = '11111111-0000-4000-8000-000000000001';

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if not exists (select 1 from public.artisans where slug = 'teste-legado' and city is null) then
    raise exception 'A public historical profile without city disappeared';
  end if;
  if exists (select 1 from public.artisans where slug = 'perfil-privado-teste')
    or exists (select 1 from public.works where slug = 'obra-perfil-privado')
    or exists (select 1 from public.public_contact_channels where value = 'https://example.test/draft')
    or exists (select 1 from storage.objects where bucket_id = 'submission-media') then
    raise exception 'Anonymous reads exposed private rows';
  end if;
  if (select count(*) from public.public_contact_channels
    where artisan_id = '11111111-0000-4000-8000-000000000001') <> 2 then
    raise exception 'The two consented public contact channels were not projected';
  end if;
  begin
    perform neighborhood, region_withheld, source_submission_id from public.artisans where slug = 'teste-legado';
    raise exception 'Anonymous reads exposed private profile columns';
  exception when insufficient_privilege then null;
  end;
  begin
    perform source_work_id from public.works where slug = 'teste-obra-legada';
    raise exception 'Anonymous reads exposed the source proposal work ID';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001","user_metadata":{"role":"admin"}}', true);
do $$
begin
  if not exists (select 1 from public.artisans where slug = 'teste-legado') then
    raise exception 'Ordinary authenticated users lost access to the public catalog';
  end if;
  if exists (select 1 from public.artisan_contacts)
    or exists (select 1 from public.artisans where slug = 'perfil-privado-teste')
    or exists (select 1 from public.works where slug = 'obra-perfil-privado')
    or exists (select 1 from storage.objects where bucket_id = 'submission-media') then
    raise exception 'Ordinary authenticated reads exposed private rows';
  end if;
  if has_column_privilege('public.artisans', 'neighborhood', 'select')
    or has_column_privilege('public.artisans', 'region_withheld', 'select')
    or has_column_privilege('public.artisans', 'source_submission_id', 'select')
    or has_column_privilege('public.works', 'source_work_id', 'select') then
    raise exception 'Ordinary authenticated users can select legacy or internal columns';
  end if;
  begin
    perform public.claim_expired_submission_uploads();
    raise exception 'Ordinary authenticated users can claim maintenance work';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001","app_metadata":{"role":"admin"}}', true);
do $$
begin
  if not exists (select 1 from public.artisans where slug = 'perfil-privado-teste' and status = 'draft')
    or not exists (select 1 from public.artisan_contacts where website_url = 'https://example.test/draft')
    or not exists (select 1 from storage.objects where bucket_id = 'submission-media') then
    raise exception 'Privacy changes broke editorial access to draft content';
  end if;
end
$$;
update public.artisan_contacts set public_website = false, public_whatsapp = false
where artisan_id = '11111111-0000-4000-8000-000000000001';
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if exists (select 1 from public.public_contact_channels
    where artisan_id = '11111111-0000-4000-8000-000000000001') then
    raise exception 'Revoked contact permissions remain visible';
  end if;
end
$$;
reset role;

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.submission_upload_sessions(id, data, files, client_hash, session_token_hash, expires_at)
values
  ('33333333-0000-4000-8000-000000000003', '{"email":"expired@example.test"}',
   '[{"path":"_incoming/test.webp"}]', repeat('a',64), repeat('b',64), now() - interval '6 minutes'),
  ('33333333-0000-4000-8000-000000000004', '{"email":"grace@example.test"}',
   '[]', repeat('a',64), repeat('b',64), now() - interval '1 minute'),
  ('33333333-0000-4000-8000-000000000005', '{"email":"active@example.test"}',
   '[]', repeat('a',64), repeat('b',64), now() + interval '1 hour');
do $$
begin
  if (select count(*) from public.claim_expired_submission_uploads()) <> 1 then
    raise exception 'Cleanup did not select only the expired session beyond the grace interval';
  end if;
  if not exists (
    select 1 from public.submission_upload_sessions
    where id = '33333333-0000-4000-8000-000000000003' and data = '{}'::jsonb
      and files = '[{"path":"_incoming/test.webp"}]'::jsonb and cleanup_claimed_at is not null
  ) then
    raise exception 'Cleanup did not remove personal data and preserve paths for Storage';
  end if;
  if exists (select 1 from public.claim_expired_submission_uploads()) then
    raise exception 'A cleanup worker reclaimed a session with an active lease';
  end if;
  update public.submission_upload_sessions set cleanup_claimed_at = now() - interval '6 minutes'
  where id = '33333333-0000-4000-8000-000000000003';
  if (select count(*) from public.claim_expired_submission_uploads()) <> 1 then
    raise exception 'Cleanup did not reclaim a failed attempt after lease expiry';
  end if;
end
$$;
reset role;