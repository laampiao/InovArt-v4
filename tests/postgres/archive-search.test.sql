do $$
declare
  craft_area uuid;
  artwork_technique uuid;
begin
  select id into strict craft_area from public.categories where slug = 'artesanato';
  select id into strict artwork_technique from public.categories where slug = 'torneamento-ceramico';
  if (select count(distinct kind) from public.categories) <> 5 then
    raise exception 'The four levels and legacy must be present';
  end if;
  if not exists (select 1 from public.categories where slug = 'madeira' and kind = 'legacy' and parent_id is null) then
    raise exception 'Ambiguous legacy material was reclassified';
  end if;
  if not exists (select 1 from public.categories where slug = 'ceramica' and kind = 'category' and parent_id = craft_area) then
    raise exception 'The legacy ceramic vocabulary has no hierarchy';
  end if;
  if not exists (select 1 from public.categories
    where id = '11111111-0000-4000-8000-000000000003' and slug = 'design'
      and kind = 'legacy' and name = 'Projeto comunitário') then
    raise exception 'A non-equivalent legacy category was changed';
  end if;
  if not exists (
    select 1 from public.categories area
    join public.categories branch on branch.parent_id = area.id
    where area.slug = 'taxonomia-design' and area.kind = 'area' and branch.slug = 'design-grafico'
  ) then raise exception 'A conflicting slug broke the seeded hierarchy'; end if;
  if not exists (
    select 1 from public.artisan_categories ac
    join public.categories c on c.id = ac.category_id
    where ac.artisan_id = '11111111-0000-4000-8000-000000000001' and c.slug = 'madeira'
  ) then raise exception 'A historical primary classification was lost'; end if;
  begin
    insert into public.categories(slug,name,kind,parent_id) values
      ('teste-hierarquia-invalida','Hierarquia inválida','technique',craft_area);
    raise exception 'An invalid parent level was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Escolha uma classificação de nível imediatamente anterior.' then raise; end if;
  end;
  begin
    update public.categories set parent_id = id where id = artwork_technique;
    raise exception 'A self-reference was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Escolha uma classificação de nível imediatamente anterior.' then raise; end if;
  end;
end
$$;

insert into public.artisans(id,slug,name,craft,city,bio,status,portrait_url)
values
  ('33333333-0000-4000-8000-000000000001','perfil-teste-busca','Pessoa criadora','Artista multidisciplinar',
   'Belo Horizonte','Artista que trabalha com diferentes linguagens.', 'published', 'https://example.test/retrato'),
  ('33333333-0000-4000-8000-000000000002','perfil-reservado-busca','Perfil reservado','Artista',
   null,'Registro não publicado.', 'draft', null);

insert into public.works(id,artisan_id,slug,title,description,materials,tools,styles,genres,status,featured,published_at,cover_url,authorship_review_required)
values
  ('33333333-0000-4000-8000-000000000011','33333333-0000-4000-8000-000000000001',
   'teste-busca-exata','Cerâmica','Objeto com processo documentado.',array['Argila'],array['Esteca'],
   array['Minimalismo'],array['Forma utilitária'],'published',true,'2026-01-10','https://example.test/obra',false),
  ('33333333-0000-4000-8000-000000000012','33333333-0000-4000-8000-000000000001',
   'teste-busca-parcial','Cerâmica azul','Objeto publicado com título mais longo.',array['Argila'],
   '{}','{}','{}','published',false,'2026-02-01',null,false),
  ('33333333-0000-4000-8000-000000000013','33333333-0000-4000-8000-000000000001',
   'rascunho-teste-busca','Segredo escondido','Obra privada.', '{}','{}','{}','{}','draft',false,null,null,false),
  ('33333333-0000-4000-8000-000000000014','33333333-0000-4000-8000-000000000002',
   'obra-autor-privado-busca','Segredo escondido','Obra com perfil privado.', '{}','{}','{}','{}','published',false,'2026-02-01',null,false);

insert into public.works(artisan_id,slug,title,description,status,published_at,authorship_review_required)
select '33333333-0000-4000-8000-000000000001', format('teste-paginado-%s',serial),
  format('Acervo seriado %s',serial), 'Ensaio de paginação para o acervo.', 'published',
  '2026-06-01'::date + serial,false
from generate_series(1,108) as series(serial);

insert into public.work_categories(work_id,category_id)
select '33333333-0000-4000-8000-000000000011', id from public.categories where slug = 'torneamento-ceramico';
insert into public.artisan_categories(artisan_id,category_id)
select '33333333-0000-4000-8000-000000000001', id from public.categories
where slug in ('ceramica-utilitaria','animacao-2d');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$
declare
  result jsonb;
  normalized jsonb;
begin
  result := public.search_artistic_archive('works','cerâmica');
  normalized := public.search_artistic_archive('works','  CERAMICA! ');
  if result is distinct from normalized or result #>> '{items,0,slug}' is distinct from 'teste-busca-exata' then
    raise exception 'Case/accent normalization or exact-match ordering failed';
  end if;

  result := public.search_artistic_archive('works','ceramca','artesanato');
  if result #>> '{items,0,slug}' is distinct from 'teste-busca-exata' or (result->>'total')::integer <> 1 then
    raise exception 'Typo and ancestor filtering failed';
  end if;
  result := public.search_artistic_archive('works','torno de oleiro','ceramica');
  if result #>> '{items,0,slug}' is distinct from 'teste-busca-exata' then
    raise exception 'Technique alias was not indexed';
  end if;
  result := public.search_artistic_archive('works','esteca minimalismo');
  if result #>> '{items,0,slug}' is distinct from 'teste-busca-exata' then
    raise exception 'Combined descriptors were not indexed';
  end if;

  result := public.search_artistic_archive('works','acervo seriado', '', 24, 96);
  if (result->>'total')::integer <> 108 or jsonb_array_length(result->'items') <> 12 then
    raise exception 'Server-side search failed beyond the first 100 records';
  end if;
  result := public.search_artistic_archive('works','','madeira');
  if result #>> '{items,0,slug}' is distinct from 'teste-obra-legada' then
    raise exception 'Old assigned categories no longer work as filters';
  end if;
  result := public.search_artistic_archive('works','segredo escondido');
  if result->>'total' is distinct from '0' or result->>'emptyCatalog' is distinct from 'false' then
    raise exception 'Draft data leaked into search, or an empty result was treated as an empty catalog';
  end if;

  result := public.search_artistic_archive('artisans','Belo Horizonte','audiovisual');
  if result #>> '{items,0,byline}' is distinct from 'Belo Horizonte'
     or result #>> '{items,0,image}' is distinct from 'https://example.test/obra'
     or result #>> '{items,0,portrait}' is distinct from 'https://example.test/retrato' then
    raise exception 'Multidisciplinary profile, city search, or separate work and portrait media failed';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001"}', true);
do $$
begin
  if (public.search_artistic_archive('artisans','Belo Horizonte','audiovisual')->>'total')::integer <> 1 then
    raise exception 'A signed-in non-editor lost the public classification filter';
  end if;
  if (public.search_artistic_archive('works','segredo escondido')->>'total')::integer <> 0 then
    raise exception 'A signed-in non-editor found a draft through search';
  end if;
end
$$;
reset role;
