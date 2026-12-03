import Link from "../components/safe-link";
import { Hero } from "@/components/hero";
import { Footer } from "@/components/footer";
import { Window } from "@/components/window";
import { LiveArchive } from "@/components/live-archive";
import { ModelArtifact } from "@/components/model-artifact";

export default function Home() {
  return (
    <main id="conteudo">
      <Hero />

      <section className="section section--ornamented" aria-labelledby="home-works">
        <div className="site-shell">
          <div className="section-head">
            <h2 id="home-works">Obras.</h2>
            <p>Conheça as criações do acervo, os processos que deram forma a elas e quem as assina.</p>
          </div>
          <LiveArchive kind="works" featured />
          <div className="section-action">
            <Link className="button" href="/trabalhos">Ver todas as obras</Link>
          </div>
        </div>
        <ModelArtifact scene="paintbrush" label="Estudo tridimensional de um pincel" className="model-ornament model-ornament--brush" decorative />
      </section>

      <section className="section" aria-labelledby="home-artists">
        <div className="site-shell">
          <div className="section-head">
            <h2 id="home-artists">Artistas.</h2>
            <p>Trajetórias que atravessam linguagens, técnicas e lugares.</p>
          </div>
          <LiveArchive kind="artisans" featured />
          <div className="section-action">
            <Link className="button" href="/artesaos">Conhecer artistas</Link>
          </div>
        </div>
      </section>

      <section className="section section--ornamented">
        <div className="site-shell">
          <Window label="Chamada pública">
            <div className="callout">
              <h2 className="display">Seu trabalho<br />tem lugar aqui.</h2>
              <div>
                <p>Artistas de diferentes localidades e áreas podem apresentar sua trajetória e enviar até três obras para avaliação editorial.</p>
                <Link className="button primary" href="/participar">Enviar uma proposta</Link>
              </div>
            </div>
          </Window>
        </div>
        <ModelArtifact scene="printRoller" label="Estudo tridimensional de um rolo de gravura" className="model-ornament model-ornament--roller" decorative />
      </section>

      <Footer />
    </main>
  );
}
