/* eslint-disable @next/next/no-img-element */
import Link from "@/components/safe-link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { demoArtisans } from "@/lib/content";
import { CATEGORY_SELECTION, loadArtisan, publicClient, safeMediaUrl } from "@/lib/archive";
import { categoryLabel, type Category } from "@/lib/artistic-taxonomy";
import { contactLink, publicContactLabels } from "@/supabase/functions/_shared/contact-channels";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const artist = await loadArtisan(slug);
  const demo = artist ? undefined : demoArtisans.find((example) => example.slug === slug);
  if (!artist && !demo) notFound();

  const name = artist?.name || demo!.name;
  const portrait = safeMediaUrl(artist?.portrait_url ?? null);
  let works: { id: string; slug: string; title: string; cover_url: string | null; materials: string[] }[] = [];
  let channels: { kind: string; value: string }[] = [];
  let classification: string[] = [];

  if (artist) {
    const client = publicClient();
    const [workResult, contactResult, taxonomyResult] = await Promise.all([
      client.from("works").select("id,slug,title,cover_url,materials")
        .eq("artisan_id", artist.id).eq("status", "published")
        .order("featured", { ascending: false }).order("published_at", { ascending: false }),
      client.from("public_contact_channels").select("kind,value").eq("artisan_id", artist.id),
      client.from("categories").select(CATEGORY_SELECTION),
    ]);
    if (workResult.error || contactResult.error || taxonomyResult.error) {
      throw new Error("O arquivo está temporariamente indisponível.");
    }
    works = workResult.data;
    channels = contactResult.data;
    const categoryMap = new Map((taxonomyResult.data as Category[]).map((category) => [category.id, category]));
    classification = (artist.artisan_categories ?? []).flatMap(({ categories }) =>
      categories ? [categoryLabel(categories, categoryMap)] : []
    );
  }

  return (
    <main id="conteudo">
      <section className="section grid-noise artisan-profile-section">
        <div className="site-shell artisan-profile-shell">
          <Link className="text-link mono" href="/artesaos">Todos os artistas</Link>
          {demo && <p className="demo-note">Perfil demonstrativo</p>}
          <header className="section-head artist-heading">
            <div>
              {artist?.city && <p className="eyebrow">{artist.city}</p>}
              <h1>{name}</h1>
              {classification.length > 0
                ? <ul className="work-detail-chips artist-classification" aria-label="Áreas e especialidades">
                  {classification.map((category) => <li key={category} className="chip">{category}</li>)}
                </ul>
                : <p className="craft-label">{artist?.craft || demo?.craft}</p>}
            </div>
            {portrait && <img className="artist-portrait" src={portrait} alt={`Retrato de ${name}`} decoding="async" />}
          </header>

          {works.length > 0 && <section aria-labelledby="artist-works">
            <h2 id="artist-works">Obras no acervo</h2>
            <div className="cards archive-cards">
              {works.map((work) => {
                const cover = safeMediaUrl(work.cover_url);
                return <Link href={`/trabalhos/${work.slug}`} key={work.id} className="card">
                  {cover
                    ? <div className="media-frame"><img src={cover} alt={work.title} loading="lazy" decoding="async" /></div>
                    : <div className="card-visual" aria-hidden="true" />}
                  <div className="card-copy"><h3>{work.title}</h3><p>{work.materials.join(" · ")}</p></div>
                </Link>;
              })}
            </div>
          </section>}

          <section className="artist-bio" aria-labelledby="artist-bio">
            <h2 id="artist-bio">Trajetória e processo</h2>
            <p className="preserve-lines">{artist?.bio || "Exemplo de como o acervo apresenta a trajetória e o processo de um artista."}</p>
            {artist?.quote && <blockquote>“{artist.quote}”</blockquote>}
            {channels.length > 0 && <div className="actions" aria-label="Canais de contato">
              {channels.map(({ kind, value }) => {
                const href = contactLink(kind, value);
                const label = publicContactLabels[kind as keyof typeof publicContactLabels];
                return href && <a key={kind} className="button" href={href} rel="noopener noreferrer">{label}</a>;
              })}
            </div>}
          </section>
        </div>
      </section>
      <Footer />
    </main>
  );
}
