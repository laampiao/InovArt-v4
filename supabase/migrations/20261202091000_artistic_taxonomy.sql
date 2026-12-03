alter table public.categories
  add column kind text not null default 'legacy',
  add column parent_id uuid references public.categories(id) on delete restrict,
  add column aliases text[] not null default '{}',
  add constraint artistic_category_kind check (kind in ('area','category','specialty','technique','legacy')),
  add constraint artistic_category_root check ((parent_id is null) = (kind in ('area','legacy'))),
  add constraint artistic_category_alias_limit check (cardinality(aliases) <= 20);

alter table public.categories drop constraint categories_name_key;
alter table public.categories add constraint artistic_category_sibling_name unique nulls not distinct (parent_id, name);
create index artistic_categories_parent_idx on public.categories(parent_id);

create function private.check_artistic_category_hierarchy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  expected_kind text;
  actual_kind text;
begin
  if tg_op = 'UPDATE' and old.kind <> new.kind
    and exists (select 1 from public.categories where parent_id = old.id) then
    raise exception 'A classificação tem subcategorias vinculadas.';
  end if;

  expected_kind := case new.kind
    when 'category' then 'area'
    when 'specialty' then 'category'
    when 'technique' then 'specialty'
  end;

  if expected_kind is not null then
    select kind into actual_kind from public.categories where id = new.parent_id for share;
    if actual_kind is distinct from expected_kind or new.parent_id = new.id then
      raise exception 'Escolha uma classificação de nível imediatamente anterior.';
    end if;
  end if;
  return new;
end;
$$;

create trigger enforce_artistic_category_hierarchy
  before insert or update of kind, parent_id on public.categories
  for each row execute function private.check_artistic_category_hierarchy();
revoke all on function private.check_artistic_category_hierarchy() from public;

-- The catalog vocabulary is public even when the visitor has a non-editorial session.
alter policy categories_public_read on public.categories to anon, authenticated;

alter table public.artisan_submissions add column category_ids uuid[] not null default '{}';
alter table public.submission_works
  add column category_ids uuid[] not null default '{}',
  add column tools text[] not null default '{}',
  add column styles text[] not null default '{}',
  add column genres text[] not null default '{}';
alter table public.works
  add column tools text[] not null default '{}',
  add column styles text[] not null default '{}',
  add column genres text[] not null default '{}';

grant select(tools,styles,genres) on public.works to anon, authenticated;

update public.artisan_submissions
set category_ids = array[craft_category_id]
where craft_category_id is not null;

insert into public.artisan_categories (artisan_id, category_id)
select id, craft_category_id
from public.artisans
where craft_category_id is not null
on conflict do nothing;

-- Keep the identifiers and historical links of the existing vocabulary.
-- Reuse identical labels and preserve distinct vocabulary that has a conflicting slug.
do $seed$
declare
  node record;
  parent uuid;
  saved_id uuid;
  seed_kind text;
  available_slug text;
  seed_slugs text[] := '{}';
  seed_ids uuid[] := '{}';
begin
  for node in
    select * from (values
      (1, 'artes-visuais', 'Artes visuais', null, array['arte visual']),
      (1, 'artes-cenicas', 'Artes cênicas', null, array['artes performativas']),
      (1, 'artesanato', 'Artesanato', null, array['artes manuais','arte popular']),
      (1, 'audiovisual', 'Audiovisual', null, array['imagem em movimento']),
      (1, 'design', 'Design', null, array['projeto visual']),
      (1, 'literatura', 'Literatura', null, array['arte da palavra']),
      (1, 'musica', 'Música', null, array['arte sonora']),
      (1, 'praticas-interdisciplinares', 'Práticas interdisciplinares', null, array['arte híbrida','multidisciplinar']),
      (2, 'desenho', 'Desenho', 'artes-visuais', array['ilustração']),
      (2, 'pintura', 'Pintura', 'artes-visuais', array['arte pictórica']),
      (2, 'escultura', 'Escultura', 'artes-visuais', array['arte tridimensional']),
      (2, 'gravura', 'Gravura', 'artes-visuais', array['impressão artística']),
      (2, 'fotografia', 'Fotografia', 'artes-visuais', array['foto','imagem fotográfica']),
      (2, 'arte-digital', 'Arte digital', 'artes-visuais', array['arte computacional','novas mídias']),
      (2, 'teatro', 'Teatro', 'artes-cenicas', array['arte teatral']),
      (2, 'danca', 'Dança', 'artes-cenicas', array['arte coreográfica']),
      (2, 'performance', 'Performance', 'artes-cenicas', array['arte da performance']),
      (2, 'circo', 'Circo', 'artes-cenicas', array['arte circense']),
      (2, 'ceramica', 'Cerâmica', 'artesanato', array['arte em argila','arte em barro','pottery']),
      (2, 'artes-textis', 'Artes têxteis', 'artesanato', array['fibra','fibras','trama','tecelagem']),
      (2, 'artes-da-madeira', 'Artes da madeira', 'artesanato', array['madeira','entalhe']),
      (2, 'joalheria', 'Joalheria', 'artesanato', array['ourivesaria','adornos']),
      (2, 'artes-do-papel', 'Artes do papel', 'artesanato', array['papel','encadernação']),
      (2, 'cinema-video', 'Cinema e vídeo', 'audiovisual', array['filme','videoarte','cine']),
      (2, 'animacao', 'Animação', 'audiovisual', array['animação digital','desenho animado']),
      (2, 'design-grafico', 'Design gráfico', 'design', array['comunicação visual','projeto gráfico']),
      (2, 'design-de-produto', 'Design de produto', 'design', array['desenho industrial','objetos']),
      (2, 'design-digital', 'Design digital', 'design', array['interface','interface digital']),
      (2, 'poesia', 'Poesia', 'literatura', array['poema','verso']),
      (2, 'prosa', 'Prosa', 'literatura', array['narrativa','conto','romance']),
      (2, 'dramaturgia', 'Dramaturgia', 'literatura', array['texto teatral']),
      (2, 'criacao-musical', 'Criação musical', 'musica', array['composição','música autoral']),
      (2, 'interpretacao-musical', 'Interpretação musical', 'musica', array['voz','instrumento']),
      (2, 'producao-musical', 'Produção musical', 'musica', array['gravação','arranjo']),
      (2, 'instalacao', 'Instalação', 'praticas-interdisciplinares', array['arte imersiva','arte espacial']),
      (2, 'arte-publica', 'Arte pública', 'praticas-interdisciplinares', array['arte urbana','intervenção','arte comunitária']),
      (3, 'desenho-de-observacao', 'Desenho de observação', 'desenho', array['estudo de desenho']),
      (3, 'ilustracao-editorial', 'Ilustração editorial', 'desenho', array['ilustração','livro ilustrado']),
      (3, 'pintura-em-tela', 'Pintura em tela', 'pintura', array['quadro']),
      (3, 'pintura-em-papel', 'Pintura em papel', 'pintura', array['aquarela']),
      (3, 'modelagem-escultorica', 'Modelagem escultórica', 'escultura', array['escultura modelada']),
      (3, 'talhe-direto', 'Talhe direto', 'escultura', array['entalhe escultórico']),
      (3, 'gravura-em-relevo', 'Gravura em relevo', 'gravura', array['matriz em relevo']),
      (3, 'fotografia-documental', 'Fotografia documental', 'fotografia', array['documentação fotográfica']),
      (3, 'fotografia-autoral', 'Fotografia autoral', 'fotografia', array['ensaio fotográfico']),
      (3, 'arte-interativa', 'Arte interativa', 'arte-digital', array['arte baseada em código']),
      (3, 'modelagem-3d-artistica', 'Modelagem 3D artística', 'arte-digital', array['escultura digital']),
      (3, 'atuacao', 'Atuação', 'teatro', array['interpretação teatral','ator','atriz']),
      (3, 'teatro-de-objetos', 'Teatro de objetos', 'teatro', array['teatro de bonecos','fantoche']),
      (3, 'danca-contemporanea', 'Dança contemporânea', 'danca', array['dança moderna']),
      (3, 'dancas-populares', 'Danças populares', 'danca', array['dança tradicional']),
      (3, 'performance-corporal', 'Performance corporal', 'performance', array['ação performática']),
      (3, 'arte-circense-acrobatica', 'Acrobacia circense', 'circo', array['acrobacia']),
      (3, 'ceramica-utilitaria', 'Cerâmica utilitária', 'ceramica', array['louça','vaso']),
      (3, 'ceramica-escultorica', 'Cerâmica escultórica', 'ceramica', array['escultura em barro','escultura em argila']),
      (3, 'bordado', 'Bordado', 'artes-textis', array['costura decorativa']),
      (3, 'tecelagem', 'Tecelagem', 'artes-textis', array['tear']),
      (3, 'cestaria', 'Cestaria', 'artes-textis', array['trançado de fibras']),
      (3, 'marcenaria-artistica', 'Marcenaria artística', 'artes-da-madeira', array['trabalho em madeira']),
      (3, 'joalheria-artesanal', 'Joalheria artesanal', 'joalheria', array['joia artesanal']),
      (3, 'encadernacao-artistica', 'Encadernação artística', 'artes-do-papel', array['livro de artista']),
      (3, 'documentario', 'Documentário', 'cinema-video', array['filme documental']),
      (3, 'ficcao-audiovisual', 'Ficção audiovisual', 'cinema-video', array['curta','longa metragem']),
      (3, 'animacao-2d', 'Animação 2D', 'animacao', array['desenho animado 2d']),
      (3, 'animacao-de-objetos', 'Animação de objetos', 'animacao', array['animação quadro a quadro']),
      (3, 'animacao-3d', 'Animação 3D', 'animacao', array['animação tridimensional']),
      (3, 'identidade-visual', 'Identidade visual', 'design-grafico', array['marca','branding']),
      (3, 'design-editorial', 'Design editorial', 'design-grafico', array['projeto editorial','diagramação']),
      (3, 'design-de-mobiliario', 'Design de mobiliário', 'design-de-produto', array['mobiliário','móvel']),
      (3, 'design-de-interface', 'Design de interface', 'design-digital', array['design de ui','interface de usuário']),
      (3, 'poesia-escrita', 'Poesia escrita', 'poesia', array['poesia em texto']),
      (3, 'poesia-oral', 'Poesia oral', 'poesia', array['declamação','slam']),
      (3, 'conto', 'Conto', 'prosa', array['ficção curta']),
      (3, 'romance', 'Romance', 'prosa', array['ficção longa']),
      (3, 'texto-dramatico', 'Texto dramático', 'dramaturgia', array['roteiro teatral']),
      (3, 'composicao-musical', 'Composição musical', 'criacao-musical', array['música original']),
      (3, 'canto', 'Canto', 'interpretacao-musical', array['voz cantada','vocal']),
      (3, 'musica-instrumental', 'Música instrumental', 'interpretacao-musical', array['execução instrumental']),
      (3, 'gravacao-musical', 'Gravação musical', 'producao-musical', array['captação sonora']),
      (3, 'instalacao-sonora', 'Instalação sonora', 'instalacao', array['espaço sonoro']),
      (3, 'muralismo', 'Muralismo', 'arte-publica', array['mural','pintura mural']),
      (4, 'desenho-a-grafite', 'Desenho a grafite', 'desenho-de-observacao', array['lápis grafite']),
      (4, 'desenho-a-carvao', 'Desenho a carvão', 'desenho-de-observacao', array['carvão vegetal']),
      (4, 'ilustracao-a-nanquim', 'Ilustração a nanquim', 'ilustracao-editorial', array['bico de pena','tinta nanquim']),
      (4, 'oleo-sobre-tela', 'Óleo sobre tela', 'pintura-em-tela', array['pintura a óleo']),
      (4, 'acrilica-sobre-tela', 'Acrílica sobre tela', 'pintura-em-tela', array['pintura acrílica']),
      (4, 'aquarela', 'Aquarela', 'pintura-em-papel', array['aguarela']),
      (4, 'modelagem-aditiva', 'Modelagem aditiva', 'modelagem-escultorica', array['modelagem manual']),
      (4, 'entalhe-em-pedra', 'Entalhe em pedra', 'talhe-direto', array['cinzelamento']),
      (4, 'xilogravura', 'Xilogravura', 'gravura-em-relevo', array['gravura em madeira','xilo']),
      (4, 'linoleogravura', 'Linoleogravura', 'gravura-em-relevo', array['linogravura']),
      (4, 'foto-reportagem', 'Fotorreportagem', 'fotografia-documental', array['foto reportagem','fotojornalismo']),
      (4, 'fotografia-analogica', 'Fotografia analógica', 'fotografia-autoral', array['fotografia em filme']),
      (4, 'arte-interativa-programada', 'Programação de interação', 'arte-interativa', array['programação criativa']),
      (4, 'escultura-3d-digital', 'Escultura 3D digital', 'modelagem-3d-artistica', array['escultura em malha']),
      (4, 'improvisacao-teatral', 'Improvisação teatral', 'atuacao', array['improviso cênico']),
      (4, 'manipulacao-de-bonecos', 'Manipulação de bonecos', 'teatro-de-objetos', array['marionete']),
      (4, 'improvisacao-coreografica', 'Improvisação coreográfica', 'danca-contemporanea', array['improviso corporal']),
      (4, 'composicao-em-roda', 'Composição em roda', 'dancas-populares', array['dança de roda']),
      (4, 'partitura-de-acoes', 'Partitura de ações', 'performance-corporal', array['sequência corporal']),
      (4, 'acrobacia-de-solo', 'Acrobacia de solo', 'arte-circense-acrobatica', array['equilíbrio acrobático']),
      (4, 'torneamento-ceramico', 'Torneamento cerâmico', 'ceramica-utilitaria', array['torno de oleiro','torno cerâmico']),
      (4, 'esmaltagem-ceramica', 'Esmaltagem cerâmica', 'ceramica-utilitaria', array['esmaltação','vidrado']),
      (4, 'modelagem-por-rolinhos', 'Modelagem por rolinhos', 'ceramica-escultorica', array['acordelado','roletes de argila']),
      (4, 'bordado-ponto-cruz', 'Ponto cruz', 'bordado', array['bordado em cruz']),
      (4, 'tecelagem-no-tear', 'Tecelagem no tear', 'tecelagem', array['trama e urdume']),
      (4, 'trancado-de-fibras', 'Trançado de fibras', 'cestaria', array['entrelaçamento']),
      (4, 'encaixe-de-madeira', 'Encaixe de madeira', 'marcenaria-artistica', array['encaixe de marcenaria']),
      (4, 'soldagem-de-joias', 'Soldagem de joias', 'joalheria-artesanal', array['solda fina']),
      (4, 'costura-copta', 'Costura copta', 'encadernacao-artistica', array['encadernação copta']),
      (4, 'entrevista-documental', 'Entrevista documental', 'documentario', array['entrevista em vídeo']),
      (4, 'montagem-audiovisual', 'Montagem audiovisual', 'ficcao-audiovisual', array['edição de vídeo']),
      (4, 'animacao-desenhada', 'Animação desenhada', 'animacao-2d', array['animação tradicional']),
      (4, 'stop-motion', 'Stop motion', 'animacao-de-objetos', array['stop-motion','quadro a quadro']),
      (4, 'animacao-por-keyframes', 'Animação por quadros-chave', 'animacao-3d', array['keyframes']),
      (4, 'composicao-tipografica', 'Composição tipográfica', 'identidade-visual', array['tipografia']),
      (4, 'diagramacao-editorial', 'Diagramação editorial', 'design-editorial', array['layout editorial']),
      (4, 'prototipagem-de-mobiliario', 'Prototipagem de mobiliário', 'design-de-mobiliario', array['maquete funcional']),
      (4, 'prototipagem-de-interface', 'Prototipagem de interface', 'design-de-interface', array['wireframe','protótipo digital']),
      (4, 'verso-livre', 'Verso livre', 'poesia-escrita', array['poesia de verso livre']),
      (4, 'performance-de-poesia', 'Performance de poesia', 'poesia-oral', array['spoken word']),
      (4, 'narracao-em-primeira-pessoa', 'Narração em primeira pessoa', 'conto', array['narrador personagem']),
      (4, 'fragmentacao-narrativa', 'Fragmentação narrativa', 'romance', array['narrativa fragmentada']),
      (4, 'escrita-de-dialogos', 'Escrita de diálogos', 'texto-dramatico', array['diálogo dramático']),
      (4, 'contraponto', 'Contraponto', 'composicao-musical', array['composição contrapontística']),
      (4, 'canto-a-capela', 'Canto a capela', 'canto', array['a cappella']),
      (4, 'improvisacao-musical', 'Improvisação musical', 'musica-instrumental', array['improviso instrumental']),
      (4, 'gravacao-multipista', 'Gravação multipista', 'gravacao-musical', array['gravação em pistas']),
      (4, 'espacializacao-sonora', 'Espacialização sonora', 'instalacao-sonora', array['áudio espacial']),
      (4, 'pintura-mural', 'Pintura mural', 'muralismo', array['pintura em parede'])
    ) as seed(depth, slug, name, parent_slug, aliases)
    order by depth
  loop
    parent := seed_ids[array_position(seed_slugs, node.parent_slug)];
    seed_kind := (array['area','category','specialty','technique'])[node.depth];

    select id into saved_id from public.categories
    where kind = 'legacy' and name = node.name
      and (slug = node.slug or node.depth = 1);

    if saved_id is not null then
      update public.categories set kind = seed_kind, parent_id = parent, aliases = node.aliases
      where id = saved_id;
    else
      available_slug := node.slug;
      while exists (select 1 from public.categories where slug = available_slug) loop
        available_slug := 'taxonomia-' || available_slug;
      end loop;
      insert into public.categories (slug, name, kind, parent_id, aliases)
      values (available_slug, node.name, seed_kind, parent, node.aliases)
      returning id into saved_id;
    end if;

    seed_slugs := array_append(seed_slugs, node.slug);
    seed_ids := array_append(seed_ids, saved_id);
  end loop;
end;
$seed$;

create schema if not exists extensions;
create extension if not exists fuzzystrmatch with schema extensions;
grant usage on schema extensions to anon, authenticated;

create function public.normalize_archive_term(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(regexp_replace(
    regexp_replace(lower(normalize(coalesce(value, ''), NFD)), U&'[\0300-\036f]', '', 'g'),
    '[^[:alnum:]]+', ' ', 'g'
  ))
$$;

create function public.rank_archive_record(search_query text, title text, corpus text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when search_query = '' then 0
    when search_query = title then 1000
    when starts_with(title, search_query || ' ') then 900
    when strpos(title, search_query) > 0 then 800
    when strpos(corpus, search_query) > 0 then 700
    else (
      select case
        when count(*) filter (where token_score is null) > 0 then null
        else 100 + avg(token_score)::integer
      end
      from (
        select (
          select max(case
            when token = word then 80
            when length(token) >= 3 and starts_with(word, token) then 60
            when length(token) between 4 and 120 and length(word) between 3 and 122 then
              case when extensions.levenshtein_less_equal(token, word, edits) <= edits then 35 end
          end)
          from regexp_split_to_table(corpus, ' ') as words(word)
        ) as token_score
        from regexp_split_to_table(search_query, ' ') as tokens(token)
        cross join lateral (select case when length(token) >= 7 then 2 else 1 end as edits) as tolerance
      ) as scores
    )
  end
$$;

create function public.search_artistic_archive(
  p_kind text,
  p_query text default '',
  p_category text default '',
  p_limit integer default 24,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive
  parameters as (
    select public.normalize_archive_term(left(p_query, 120)) as query,
           coalesce(p_category, '') as category,
           greatest(1, least(coalesce(p_limit, 24), 48)) as page_limit,
           greatest(0, coalesce(p_offset, 0)) as page_offset
  ),
  ancestry as (
    select id as descendant_id, id as ancestor_id, parent_id
    from public.categories
    union all
    select tree.descendant_id, parent.id, parent.parent_id
    from ancestry as tree
    join public.categories as parent on parent.id = tree.parent_id
  ),
  catalog as materialized (
    select a.id, a.slug, a.name as title, a.craft as subtitle, a.city as byline,
      a.portrait_url, null::text as cover_url, a.featured, a.published_at,
      concat_ws(' ', a.name, a.craft, a.bio, a.city) as base_text
    from public.artisans as a
    where p_kind = 'artisans' and a.status = 'published'
    union all
    select w.id, w.slug, w.title, array_to_string(w.materials, ' · '), a.name,
      null, w.cover_url, w.featured, w.published_at,
      concat_ws(' ', w.title, w.description, a.name, array_to_string(w.materials, ' '),
        array_to_string(w.tools, ' '), array_to_string(w.styles, ' '), array_to_string(w.genres, ' '))
    from public.works as w
    join public.artisans as a on a.id = w.artisan_id and a.status = 'published'
    where p_kind = 'works' and w.status = 'published'
  ),
  assigned_categories as (
    select artisan_id as record_id, category_id from public.artisan_categories where p_kind = 'artisans'
    union all
    select work_id, category_id from public.work_categories where p_kind = 'works'
  ),
  classifications as (
    select assigned.record_id,
      array_agg(distinct c.slug) as category_slugs,
      string_agg(distinct concat_ws(' ', c.name, array_to_string(c.aliases, ' ')), ' ') as category_text
    from assigned_categories as assigned
    join ancestry as tree on tree.descendant_id = assigned.category_id
    join public.categories as c on c.id = tree.ancestor_id
    cross join parameters
    where parameters.query <> '' or parameters.category <> ''
    group by assigned.record_id
  ),
  ranked as materialized (
    select catalog.id, catalog.slug, catalog.title, catalog.subtitle, catalog.byline,
      catalog.portrait_url, catalog.cover_url, catalog.featured, catalog.published_at,
      case when parameters.query = '' then 0 else public.rank_archive_record(
        parameters.query,
        public.normalize_archive_term(catalog.title),
        public.normalize_archive_term(concat_ws(' ', catalog.base_text, classifications.category_text))
      ) end as score
    from catalog
    cross join parameters
    left join classifications on classifications.record_id = catalog.id
    where parameters.category = '' or parameters.category = any(classifications.category_slugs)
  ),
  page as (
    select id, slug, title, subtitle, byline, portrait_url, cover_url, featured, published_at, score
    from ranked where score is not null
    order by score desc, featured desc, published_at desc nulls last, slug
    limit (select page_limit from parameters)
    offset (select page_offset from parameters)
  )
  select jsonb_build_object(
    'emptyCatalog', not exists (select from catalog),
    'total', (select count(*) from ranked where score is not null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', page.slug,
        'title', page.title,
        'subtitle', page.subtitle,
        'byline', page.byline,
        'portrait', page.portrait_url,
        'image', coalesce(page.cover_url, example.cover_url),
        'imageTitle', coalesce(example.title, page.title)
      ) order by page.score desc, page.featured desc, page.published_at desc nulls last, page.slug)
      from page
      left join lateral (
        select w.cover_url, w.title
        from public.works as w
        where p_kind = 'artisans' and w.artisan_id = page.id
          and w.status = 'published' and w.cover_url is not null
        order by w.featured desc, w.published_at desc nulls last, w.slug
        limit 1
      ) as example on true
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.normalize_archive_term(text) from public;
revoke all on function public.rank_archive_record(text,text,text) from public;
revoke all on function public.search_artistic_archive(text,text,text,integer,integer) from public;
grant execute on function public.normalize_archive_term(text) to anon, authenticated;
grant execute on function public.rank_archive_record(text,text,text) to anon, authenticated;
grant execute on function public.search_artistic_archive(text,text,text,integer,integer) to anon, authenticated;
