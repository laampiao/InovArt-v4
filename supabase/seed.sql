-- Loaded only by the local CLI or the explicit local bootstrap command.
-- Fictional catalog for manual search and curation exercises.
with practices(area_slug, technique_slug, collective, work_name, material, tool, style, genre, city) as (
  values
    ('artesanato','torneamento-ceramico','Oficina de Argila','Caderno de cerâmica','Argila','Torno','Minimalismo','Cerâmica utilitária','Belo Horizonte'),
    ('artes-visuais','aquarela','Ateliê Horizonte','Paisagem em aquarela','Papel','Pincel','Figuração','Paisagem','Recife'),
    ('artes-visuais','fotografia-analogica','Grupo Luz','Ensaio fotográfico','Filme','Câmera analógica','Documental','Retrato','São Paulo'),
    ('audiovisual','stop-motion','Quadro a Quadro','Movimento de papel','Papel','Câmera','Experimental','Animação','Curitiba'),
    ('musica','contraponto','Estúdio Entretons','Estudo de contraponto','Papel','Piano','Instrumental','Música de câmara','Salvador'),
    ('artes-cenicas','manipulacao-de-bonecos','Núcleo de Teatro','História de um boneco','Tecido','Marionete','Popular','Teatro de objetos','Belém'),
    ('design','composicao-tipografica','Oficina da Letra','Forma e letra','Papel','Prensa','Tipográfico','Identidade visual','Brasília'),
    ('literatura','verso-livre','Círculo das Palavras','Caderno de versos','Papel','Caneta','Contemporâneo','Poesia','Porto Alegre')
),
artists as (
  select md5('inovart-local:artist:' || p.technique_slug || ':' || n)::uuid as id,
    'demo-' || p.technique_slug || '-' || n as slug, p.*, n,
    area.id as area_id, technique.id as technique_id, technique.name as technique
  from practices p
  join public.categories area on area.slug = p.area_slug
  join public.categories technique on technique.slug = p.technique_slug
  cross join generate_series(1, 2) as artist_number(n)
),
artist_records as (
  insert into public.artisans (id, slug, name, craft, craft_category_id, city, bio, status, featured, published_at)
  select id, slug, collective || ' — ' || n, technique, technique_id,
    case when n = 1 then city end,
    'Perfil fictício de teste local, com pesquisa e trabalhos em ' || lower(technique) || '.',
    'published', n = 1, '2026-01-01 00:00:00+00'::timestamptz + n * interval '1 day'
  from artists
  on conflict (id) do nothing
  returning id
),
artist_links as (
  insert into public.artisan_categories (artisan_id, category_id)
  select artist_records.id, category_id
  from artist_records join artists using (id)
  cross join lateral unnest(array[area_id, technique_id]) as categories(category_id)
  on conflict do nothing
),
work_samples as (
  select md5('inovart-local:work:' || slug || ':' || edition)::uuid as work_id,
    artists.*, edition, 'demo-obra-' || technique_slug || '-' || n || '-' || edition as work_slug
  from artists
  cross join generate_series(1, 8) as work_number(edition)
),
work_records as (
  insert into public.works (
    id, artisan_id, slug, title, description, materials, tools, styles, genres, year,
    status, price_cents, featured, published_at, authorship_review_required
  )
  select work_id, id, work_slug, work_name || ' ' || n || '.' || edition,
    'Obra fictícia para testes locais de ' || lower(technique) || ' e classificação artística.',
    array[material], array[tool], array[style], array[genre], 2025,
    'published', case when edition % 3 = 0 then null else 10000 + 1500 * edition end,
    edition = 1, '2026-01-01 00:00:00+00'::timestamptz + edition * interval '1 day', false
  from work_samples
  where exists (select 1 from artist_records where artist_records.id = work_samples.id)
     or exists (select 1 from public.artisans where artisans.id = work_samples.id)
  on conflict (id) do nothing
  returning id
)
insert into public.work_categories (work_id, category_id)
select work_records.id, technique_id
from work_records join work_samples on work_samples.work_id = work_records.id
on conflict do nothing;
