/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from "react";
import Link from "./safe-link";
import { XpImageFrame } from "./xp-image-frame";
import {
  ARCHIVE_PAGE_SIZE, CATEGORY_SELECTION, archiveFailure, publicClient, safeMediaUrl, searchArchive,
  type ArchiveItem, type ArchiveKind, type ArchiveResult,
} from "@/lib/archive";
import { categoryLabel, categoryPath, normalizeArchiveText, sortCategories, type Category } from "@/lib/artistic-taxonomy";
import { categoryNames, demoArtisans, demoWorks } from "@/lib/content";
import styles from "./live-archive.module.css";

const DEFAULT_SEARCH = { query: "", category: "", page: 0 };

function ArchiveCard({ item, index, kind, headingLevel }: {
  item: ArchiveItem;
  index: number;
  kind: ArchiveKind;
  headingLevel: 2 | 3;
}) {
  const cardRef = useRef<HTMLAnchorElement>(null);
  const frameRef = useRef(0);
  const pointRef = useRef({ x: 0, y: 0 });
  const CardHeading = headingLevel === 2 ? "h2" : "h3";
  const isArtist = kind === "artisans";
  const image = safeMediaUrl(item.image);
  const portrait = isArtist ? safeMediaUrl(item.portrait) : null;

  useEffect(() => () => window.cancelAnimationFrame(frameRef.current), []);

  function handlePointerMove(event: PointerEvent<HTMLAnchorElement>) {
    if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    pointRef.current = {
      x: (event.clientX - bounds.left) / bounds.width - 0.5,
      y: (event.clientY - bounds.top) / bounds.height - 0.5,
    };
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => {
      const card = cardRef.current;
      const point = pointRef.current;
      if (card) {
        card.style.setProperty("--card-rx", `${point.y * -7}deg`);
        card.style.setProperty("--card-ry", `${point.x * 9}deg`);
        card.style.setProperty("--card-light-x", `${(point.x + 0.5) * 100}%`);
        card.style.setProperty("--card-light-y", `${(point.y + 0.5) * 100}%`);
      }
      frameRef.current = 0;
    });
  }

  function resetTilt() {
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    cardRef.current?.style.setProperty("--card-rx", "0deg");
    cardRef.current?.style.setProperty("--card-ry", "0deg");
  }

  return (
    <Link
      ref={cardRef}
      className={`card depth-card ${isArtist && !image ? styles.artistWithoutCover : ""}`}
      href={`/${isArtist ? "artesaos" : "trabalhos"}/${item.slug}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
    >
      {(image || !isArtist) && (
        <XpImageFrame className="xp-image-frame--card" label="Imagem da obra" status={item.imageTitle}>
          {image ? (
            <div className="media-frame">
              <img src={image} alt={item.imageTitle} loading="lazy" decoding="async" />
            </div>
          ) : (
            <div
              className="card-visual"
              aria-hidden="true"
              style={{
                background: ["var(--cream)", "var(--blue)", "var(--green)"][index % 3],
                "--tilt": index % 2 ? "7deg" : "-7deg",
              } as CSSProperties}
            />
          )}
        </XpImageFrame>
      )}
      <div className={`card-copy ${styles.cardCopy}`}>
        <div className={styles.identity}>
          {portrait && <img src={portrait} alt="" className={styles.portrait} loading="lazy" decoding="async" />}
          <div>
            {item.byline && <span className="chip">{item.byline}</span>}
            <CardHeading>{item.title}</CardHeading>
            {item.subtitle && <p>{item.subtitle}</p>}
          </div>
        </div>
        <span className="card-arrow" aria-hidden="true">↗</span>
      </div>
    </Link>
  );
}

function demoItems(kind: ArchiveKind, query: string, filter: string, categories: readonly Category[]): ArchiveItem[] {
  const examples = kind === "artisans"
    ? demoArtisans.map((item) => ({ slug: item.slug, title: item.name, subtitle: item.craft, category: item.category }))
    : demoWorks.map((item) => ({ slug: item.slug, title: item.title, subtitle: item.material, category: item.category }));
  const byId = new Map(categories.map((category) => [category.id, category]));
  const bySlug = new Map(categories.map((category) => [category.slug, category]));
  const queryWords = normalizeArchiveText(query).split(" ").filter(Boolean);

  return examples.flatMap(({ slug, title, subtitle, category }) => {
    const categoryNode = bySlug.get(category);
    const path = categoryNode ? categoryPath(categoryNode, byId) : [];
    const terms = path.flatMap(({ name, aliases }) => [name, ...aliases]);
    const text = normalizeArchiveText([title, subtitle, categoryNames[category], ...terms].join(" "));
    if (filter && filter !== category && !path.some((entry) => entry.slug === filter)) return [];
    if (!queryWords.every((word) => text.includes(word))) return [];
    return [{ slug, title, subtitle, byline: null, portrait: null, image: null, imageTitle: title }];
  });
}

export function LiveArchive({ kind, featured = false }: { kind: ArchiveKind; featured?: boolean }) {
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState(DEFAULT_SEARCH);
  const [attempt, setAttempt] = useState(0);
  const [vocabulary, setVocabulary] = useState<{ attempt: number; list: Category[]; failure: string | null }>();
  const [response, setResponse] = useState<{ key: string; result: ArchiveResult | null; failure?: string }>();
  const limit = featured ? 3 : ARCHIVE_PAGE_SIZE;
  const key = JSON.stringify([kind, search, limit, attempt]);

  useEffect(() => {
    if (featured) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await publicClient().from("categories").select(CATEGORY_SELECTION)
          .abortSignal(controller.signal);
        if (!controller.signal.aborted) {
          setVocabulary({ attempt, list: sortCategories((data ?? []) as Category[]), failure: error ? archiveFailure(error) : null });
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setVocabulary({ attempt, list: [], failure: error instanceof Error ? error.message : "A classificação está indisponível." });
      }
    })();
    return () => controller.abort();
  }, [attempt, featured]);

  useEffect(() => {
    const controller = new AbortController();
    void searchArchive({ kind, ...search, limit, signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(0, Math.ceil(result.total / limit) - 1);
        if (search.page > lastPage) {
          setSearch((current) => current === search ? { ...search, page: lastPage } : current);
        } else {
          setResponse({ key, result });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResponse({ key, result: null,
          failure: error instanceof Error ? error.message : "Não foi possível consultar o acervo." });
      },
    );
    return () => controller.abort();
  }, [key, kind, search, limit]);

  const categories = vocabulary?.list;
  const categoryMap = useMemo(() => new Map(categories?.map((category) => [category.id, category])), [categories]);
  const current = response?.key === key ? response : undefined;
  const result = current?.result;
  const isDemo = Boolean(result?.emptyCatalog);
  const items = isDemo ? demoItems(kind, search.query, search.category, categories ?? []).slice(0, limit) : result?.items ?? [];
  const total = isDemo ? items.length : result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / limit));

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch({ query: searchText.trim(), category: search.category, page: 0 });
  }

  function clearSearch() {
    setSearchText("");
    setSearch(DEFAULT_SEARCH);
  }

  return (
    <>
      {!featured && (
        <form className="archive-controls" role="search" aria-label={kind === "artisans" ? "Buscar artistas" : "Buscar obras"} onSubmit={applySearch}>
          <div className="field">
            <label htmlFor="archive-search">Buscar no acervo</label>
            <div className="archive-query-row"><input id="archive-search" type="search" value={searchText} maxLength={120}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder={kind === "artisans" ? "Nome, área ou especialidade" : "Título, artista, técnica ou material"}
            /><button type="submit" className="button primary">Buscar</button></div>
          </div>
          <div className="field">
            <label htmlFor="archive-category">Classificação artística</label>
            <select
              id="archive-category"
              value={search.category}
              onChange={(event) => setSearch({ query: searchText.trim(), category: event.target.value, page: 0 })}
              disabled={!categories?.length}
            >
              <option value="">Todas as classificações</option>
              {categories?.filter(({ kind }) => kind !== "legacy").map((category) => (
                <option value={category.slug} key={category.id}>{categoryLabel(category, categoryMap)}</option>
              ))}
              {categories?.some(({ kind }) => kind === "legacy") && <optgroup label="Classificações anteriores">
                {categories.filter(({ kind }) => kind === "legacy").map((category) => (
                  <option value={category.slug} key={category.id}>{category.name}</option>
                ))}
              </optgroup>}
            </select>
          </div>
          <button type="button" className="button" onClick={clearSearch}>Limpar filtros</button>
        </form>
      )}

      {!featured && vocabulary?.attempt === attempt && vocabulary.failure && (
        <div role="alert">
          <p>Classificações indisponíveis. {vocabulary.failure}</p>
          <button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Recarregar filtros</button>
        </div>
      )}

      {!current ? (
        <div className="archive-loading" role="status">Consultando o acervo…</div>
      ) : !result ? (
        <div className="window form-padding">
          <p role="alert">{current.failure}</p>
          <button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Tentar novamente</button>
        </div>
      ) : (
        <>
          {isDemo && <p className="demo-note">Exemplos demonstrativos enquanto o acervo está em formação</p>}
          {!featured && <p className="mono result-count" role="status">
            {total} {isDemo ? (total === 1 ? "exemplo" : "exemplos") : (total === 1 ? "resultado" : "resultados")}
          </p>}
          <div className="cards archive-cards">
            {items.map((item, index) => (
              <ArchiveCard item={item} index={index} kind={kind} headingLevel={featured ? 3 : 2} key={item.slug} />
            ))}
          </div>
          {!items.length && (
            <div className="window form-padding">
              <p>Nenhum resultado encontrado.</p>

            </div>
          )}
          {!featured && pageCount > 1 && (
            <nav aria-label="Paginação do acervo" className={styles.pagination}>
              <button type="button" className="button" disabled={search.page === 0}
                onClick={() => setSearch({ ...search, page: search.page - 1 })}>Anterior</button>
              <span className="mono">Página {search.page + 1} de {pageCount}</span>
              <button type="button" className="button" disabled={search.page + 1 === pageCount}
                onClick={() => setSearch({ ...search, page: search.page + 1 })}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </>
  );
}
