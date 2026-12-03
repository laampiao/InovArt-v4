/* eslint-disable @next/next/no-img-element */
import Link from "../../../components/safe-link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { XpImageFrame } from "@/components/xp-image-frame";
import { demoWorks } from "@/lib/content";
import { CATEGORY_SELECTION, loadWork, publicClient, safeMediaUrl } from "@/lib/archive";
import { categoryLabel, type Category } from "@/lib/artistic-taxonomy";
import { formatBrlFromCents } from "@/lib/currency";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const work = await loadWork(slug);
  const demo = work ? undefined : demoWorks.find((item) => item.slug === slug);

  if (!work && !demo) notFound();

  const title = work?.title || demo!.title;
  const image = safeMediaUrl(work?.cover_url || null);
  const [mediaResult, taxonomyResult] = await Promise.all([
    work ? publicClient().from("work_media").select("url,alt_text").eq("work_id", work.id).order("position") : null,
    work ? publicClient().from("categories").select(CATEGORY_SELECTION) : null,
  ]);
  if (mediaResult?.error || taxonomyResult?.error) throw new Error("O arquivo está temporariamente indisponível.");
  const media = mediaResult?.data ?? [];
  const categoryMap = new Map(((taxonomyResult?.data ?? []) as Category[]).map((category) => [category.id, category]));
  const seenMedia = new Set(image ? [image] : []);
  const galleryMedia = media.flatMap((item) => {
    const url = safeMediaUrl(item.url);
    if (!url || seenMedia.has(url)) return [];
    seenMedia.add(url);
    return [{ ...item, url }];
  });
  const materials = work?.materials.length
    ? work.materials
    : [demo?.material || "Material em coleta"];
  const categories = work?.work_categories?.flatMap(({ categories }) =>
    categories ? [categoryLabel(categories, categoryMap)] : []
  ) ?? [];
  const artisticDetails = [
    { label: "Ferramentas", values: work?.tools ?? [] },
    { label: "Estilos", values: work?.styles ?? [] },
    { label: "Gêneros", values: work?.genres ?? [] },
  ];

  return (
    <main id="conteudo">
      <section className="section grid-noise work-detail-section">
        <div className="site-shell work-detail-shell">
          <Link className="text-link mono" href="/trabalhos">
            ← Todos os trabalhos
          </Link>

          {demo && (
            <p className="demo-note">
              Estudo demonstrativo · objeto e autoria aguardam registro real
            </p>
          )}

          <div className="work-detail-layout">
            <div className="work-detail-media">
              <XpImageFrame
                className="xp-image-frame--work"
                label="registro_do_trabalho.webp"
                status={`${title} • visualização 100%`}
              >
                {image ? (
                  <img
                    className="work-detail-cover"
                    src={image}
                    alt={title}
                    decoding="async"
                    fetchPriority="high"
                  />
                ) : (
                  <div
                    className="card-visual work-detail-cover work-detail-placeholder"
                    data-code="imagem pendente"
                  />
                )}
              </XpImageFrame>

              {galleryMedia.length > 0 && (
                <section className="work-detail-gallery" aria-labelledby="gallery-title">
                  <div className="work-detail-gallery-heading">
                    <p className="eyebrow" id="gallery-title">
                      Registros complementares
                    </p>
                    <span className="mono">{String(galleryMedia.length).padStart(2, "0")} arquivos</span>
                  </div>
                  <div className="media-gallery">
                    {galleryMedia.map((item, index) => (
                      <figure key={item.url}>
                        <XpImageFrame
                          className="xp-image-frame--gallery"
                          label={`detalhe_${String(index + 1).padStart(2, "0")}.webp`}
                          status={item.alt_text || `Detalhe de ${title}`}
                        >
                          <img
                            src={item.url}
                            alt={item.alt_text || `Detalhe de ${title}`}
                            loading="lazy"
                            decoding="async"
                          />
                        </XpImageFrame>
                        {item.alt_text && <figcaption>{item.alt_text}</figcaption>}
                      </figure>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <article className="work-detail-copy">
              {work?.year && <p className="eyebrow">Obra de {work.year}</p>}
              <h1>{title}</h1>

              <p className="work-detail-description">
                {work?.description ||
                  "Espaço reservado à história da peça, ao processo e às escolhas de quem a produziu."}
              </p>

              <dl className="work-detail-record">
                {work?.availability && <div><dt>Disponibilidade</dt><dd>{{ available: "Disponível", unavailable: "Indisponível", sold: "Vendida" }[work.availability]}</dd></div>}
                <div>
                  <dt>Materialidade</dt>
                  <dd>{materials.join(" · ")}</dd>
                </div>
                <div>
                  <dt>Ano</dt>
                  <dd>{work?.year || "Em coleta"}</dd>
                </div>
                <div>
                  <dt>Preço</dt>
                  <dd>{formatBrlFromCents(work?.price_cents)}</dd>
                </div>
                <div>
                  <dt>Envio / retirada</dt>
                  <dd>{work?.shipping_details || "A combinar com o artista"}</dd>
                </div>
                {artisticDetails.map(({ label, values }) => values.length > 0 &&
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{values.join(" · ")}</dd>
                  </div>
                )}
                {categories.length > 0 && (
                  <div className="work-detail-record-wide">
                    <dt>Classificação artística</dt>
                    <dd className="work-detail-chips">
                      {categories.map((category) => (
                        <span className="chip" key={category}>
                          {category}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>

              {work?.artisans && (
                <Link className="button primary work-detail-author" href={`/artesaos/${work.artisans.slug}`}>
                  Conhecer {work.artisans.name} ↗
                </Link>
              )}

              <Link className="text-link work-detail-index" href="/contato?assunto=autoria#formulario-contato">Comunicar problema de autoria</Link>
            </article>
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
