-- Rows created before the December migrations.
insert into public.categories(id,slug,name,description)
values ('11111111-0000-4000-8000-000000000003','design','Projeto comunitário',
'Classificação editorial antiga com um slug que coincide com a nova taxonomia.');

insert into public.artisans(id,slug,name,craft,neighborhood,bio,status)
values ('11111111-0000-4000-8000-000000000001','teste-legado','Legado de teste','Entalhe','Bairro reservado',
'Perfil de teste que comprova a preservação de registros anteriores.', 'published');
insert into public.works(id,artisan_id,slug,title,description,materials,status)
values ('11111111-0000-4000-8000-000000000002','11111111-0000-4000-8000-000000000001',
'teste-obra-legada','Obra de teste anterior','Descrição para a obra legada de teste.',array['Madeira'],'published');

update public.artisans set craft_category_id = (
  select id from public.categories where slug = 'madeira'
) where slug = 'teste-legado';

insert into public.work_categories(work_id,category_id)
select '11111111-0000-4000-8000-000000000002', id
from public.categories where slug = 'madeira';
