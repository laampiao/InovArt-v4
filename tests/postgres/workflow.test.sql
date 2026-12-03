do $$
begin
  if not exists (
    select 1 from public.artisans a join public.works w on w.artisan_id = a.id
    where a.slug = 'teste-legado' and a.neighborhood = 'Bairro reservado' and a.city is null
      and w.status = 'published' and not w.authorship_review_required
  ) then raise exception 'The upgrade changed legacy records'; end if;
end
$$;

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.save_submission(
  '22222222-0000-4000-8000-000000000001',
  jsonb_build_object(
    'name','Artista multidisciplinar','bio','Produções em diferentes linguagens com trajetória documentada.',
    'email','proposta@example.test','city','  Recife  ','neighborhood','Coluna antiga recusada',
    'website_url','https://example.test/portfolio','whatsapp','5581999999999',
    'public_website',true,'public_whatsapp',false,'consent',true,'authorship_policy_version','2026-12-02',
    'category_ids',(select jsonb_agg(id) from (select id from public.categories where kind='area' order by slug limit 2) areas)
  ),
  null,
  jsonb_build_array(jsonb_build_object(
    'title','Obra de teste multidisciplinar','description','Registro do processo e da criação humana.',
    'materials',jsonb_build_array('Papel'),'tools',jsonb_build_array('Câmera'),
    'styles',jsonb_build_array('Experimental'),'genres',jsonb_build_array('Retrato'),
    'category_ids',(select jsonb_agg(id) from (select id from public.categories where kind='specialty' order by slug limit 1) specialties),
    'authorship','human_original',
    'price_cents',12500,'shipping_details','Retirada no ateliê','position',0,'image_paths','[]'::jsonb
  ))
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001"}', true);
do $$
begin
  begin
    perform public.review_submission('22222222-0000-4000-8000-000000000001','approved','');
    raise exception 'An ordinary authenticated user approved a proposal';
  exception when raise_exception then
    if sqlerrm <> 'Forbidden' then raise; end if;
  end;
end
$$;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001","app_metadata":{"role":"admin"}}', true);
select public.review_submission('22222222-0000-4000-8000-000000000001','approved','Autoria revisada');
select public.review_submission('22222222-0000-4000-8000-000000000001','approved','Repetição da solicitação');

do $$
declare
  profile_id uuid;
  catalog_work_id uuid;
  manual_work uuid;
begin
  select id into strict profile_id from public.artisans where slug = 'artesao-22222222-0000-4000-8000-000000000001'
    and status = 'draft' and city = 'Recife';
  if (select count(*) from public.artisan_categories where artisan_id = profile_id) <> 2 then
    raise exception 'Artist disciplines were not copied';
  end if;
  select id into strict catalog_work_id from public.works where artisan_id = profile_id and status = 'draft'
    and tools = array['Câmera'] and styles = array['Experimental'] and genres = array['Retrato']
    and price_cents = 12500 and shipping_details = 'Retirada no ateliê';
  if (select count(*) from public.work_categories where work_id = catalog_work_id) <> 1 then
    raise exception 'Work specialty was not copied';
  end if;
  if not exists (select 1 from public.submission_works
    where submission_id = '22222222-0000-4000-8000-000000000001'
      and authorship_policy_version = '2026-12-02' and authorship = 'human_original'
  ) then raise exception 'The authorship evidence was not retained'; end if;

  perform public.publish_editorial_record('artisans',profile_id,'{}'::jsonb);
  perform public.publish_editorial_record('works',catalog_work_id,'{}'::jsonb);

  manual_work := public.save_editorial_record('works',null,jsonb_build_object(
    'title','Obra manual','slug','obra-manual','description','Criada diretamente na curadoria.',
    'artisan_id',profile_id,'materials','[]'::jsonb,'category_ids','[]'::jsonb
  ));
  begin
    perform public.publish_editorial_record('works',manual_work,'{}'::jsonb);
    raise exception 'Manual work published without an authorship review';
  exception when check_violation then null;
  end;
  perform public.save_editorial_record('works',manual_work,jsonb_build_object(
    'title','Obra manual','slug','obra-manual','description','Criada diretamente na curadoria.',
    'artisan_id',profile_id,'materials','[]'::jsonb,'category_ids','[]'::jsonb,'confirm_authorship',true
  ));
  perform public.publish_editorial_record('works',manual_work,'{}'::jsonb);
end
$$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  if (select count(*) from public.public_contact_channels c
      join public.artisans a on a.id = c.artisan_id
      where a.city = 'Recife' and c.kind = 'website') <> 1 then
    raise exception 'Authorized website did not become public';
  end if;
  if exists (select 1 from public.public_contact_channels where value = '5581999999999') then
    raise exception 'Private WhatsApp became public';
  end if;
  if not exists (select 1 from public.works where slug = 'obra-manual' and status = 'published') then
    raise exception 'Manual reviewed work did not become public';
  end if;
end
$$;
reset role;
