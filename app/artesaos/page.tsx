import { Footer } from "@/components/footer";
import { LiveArchive } from "@/components/live-archive";

export const metadata = { title: "Artistas" };

export default function Page() {
  return (
    <main id="conteudo">
      <section className="section grid-noise">
        <div className="site-shell">
          <div className="section-head">
            <h1>Artistas.</h1>
            <p>Conheça quem faz parte do acervo e explore as áreas em que cada artista atua.</p>
          </div>
          <LiveArchive kind="artisans" />
        </div>
      </section>
      <Footer />
    </main>
  );
}
