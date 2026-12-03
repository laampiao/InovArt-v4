insert into auth.users(id, email_confirmed_at, raw_app_meta_data) values
 ('d1011111-1000-4000-8000-000000000001', now(), '{}'),
 ('d1011111-1000-4000-8000-000000000002', now(), '{}'),
 ('d1011111-1000-4000-8000-000000000003', null, '{}'),
 ('d1011111-1000-4000-8000-000000000004', now(), '{"role":"editor"}');

select set_config('test.categories', (select jsonb_agg(id)::text from
  (select id from public.categories where kind = 'area' order by name limit 2) areas), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000003","user_metadata":{"role":"admin"}}', true);
do $$
begin
  begin
    perform public.artist_save_profile('{}', false);
    raise exception 'Unconfirmed account saved a profile';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000001"}', true);
select public.artist_save_profile(jsonb_build_object(
  'name','Artista dos Ensaios','bio','Uma trajetória artística com práticas de várias linguagens.',
  'city','Vitória','category_ids',current_setting('test.categories')::jsonb,'email','fixture@example.test',
  'public_email',true
), true);

insert into storage.objects(bucket_id,name) values
  ('artist-review-media','d1011111-1000-4000-8000-000000000001/22222222-2222-4222-8222-222222222222.webp');

do $$
begin
  begin
    perform public.artist_owned_works();
    raise exception 'Pending account accessed its production area';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.editorial_review_artist(auth.uid(),'approved');
    raise exception 'Artist approved its own account';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000004","app_metadata":{"role":"editor"}}', true);
select set_config('test.artist', public.editorial_review_artist('d1011111-1000-4000-8000-000000000001','approved')::text, true);

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000001"}', true);
select set_config('test.content', jsonb_build_object(
  'title','Obra inicial','description','Descrição manual da obra e de seu processo criativo.',
  'category_ids',current_setting('test.categories')::jsonb,
  'image_paths',jsonb_build_array('d1011111-1000-4000-8000-000000000001/22222222-2222-4222-8222-222222222222.webp'),
  'authorship_confirmed',true,'price_cents',3000
)::text, true);
select set_config('test.revision',public.artist_save_work(null,null,current_setting('test.content')::jsonb)::text,true);
select public.artist_submit_work(current_setting('test.revision')::uuid);

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000002","user_metadata":{"role":"admin"}}', true);
do $$
begin
  if exists(select 1 from public.artist_applications) or exists(select 1 from public.artist_work_revisions)
    or exists(select 1 from storage.objects where bucket_id = 'artist-review-media') then
    raise exception 'A second artist accessed private records or files';
  end if;
  begin
    perform public.editorial_review_work(current_setting('test.revision')::uuid,'approved');
    raise exception 'Editable metadata escalated privileges';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000004","app_metadata":{"role":"editor"}}', true);
select public.editorial_review_work(current_setting('test.revision')::uuid,'approved');
reset role;
insert into storage.objects(bucket_id,name) values ('public-media','artist-works/cc040000-0000-4000-8000-000000000001/image-0.webp');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('test.work', public.editorial_review_work(current_setting('test.revision')::uuid,'published','',
  '[{"url":"https://isolated.example/storage/v1/object/public/public-media/artist-works/cc040000-0000-4000-8000-000000000001/image-0.webp"}]',
  'd1011111-1000-4000-8000-000000000004')::text, true);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000001"}', true);
select public.artist_update_work_commerce(current_setting('test.work')::uuid,null,'sold');
select set_config('test.second_revision',public.artist_save_work(null,current_setting('test.work')::uuid,
  (current_setting('test.content')::jsonb - 'image_paths') || '{"title":"Nova versão"}')::text,true);
select public.artist_submit_work(current_setting('test.second_revision')::uuid);
select public.artist_save_profile(jsonb_build_object(
  'name','Artista dos Ensaios','bio','Uma trajetória artística com práticas de várias linguagens.',
  'category_ids',current_setting('test.categories')::jsonb,'email','fixture@example.test','public_email',false
), true);
reset role;
set local role anon;
do $$
begin
  if not exists(select 1 from public.works where id=current_setting('test.work')::uuid and status='published'
      and title='Obra inicial' and availability='sold' and price_cents is null) then
    raise exception 'A pending revision hid the approved work or overwrote immediate commerce changes';
  end if;
  if exists(select 1 from public.public_contact_channels where artisan_id=current_setting('test.artist')::uuid) then
    raise exception 'Revoked contact remained public';
  end if;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1011111-1000-4000-8000-000000000001"}', true);
select public.artist_withdraw_work(current_setting('test.work')::uuid,'deleted',true);
reset role;
set local role anon;
do $$
begin
  if exists(select 1 from public.works where id=current_setting('test.work')::uuid) then
    raise exception 'Withdrawn work remained public';
  end if;
end
$$;
reset role;
