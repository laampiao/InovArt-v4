import { Footer } from "@/components/footer";
import Link from "@/components/safe-link";
import { Window } from "@/components/window";

export const metadata = { title: "Sobre" };

export default function Page() {
  return (
    <main id="conteudo">
      <section className="section grid-noise">
        <div className="site-shell">
          <div className="section-head">
            <h1>Sobre.</h1>
            <p>O InovArt é um acervo digital dedicado a divulgar, preservar e valorizar a criação artística humana.</p>
          </div>

          <div className="cards">
            <Window label="Origem">
              <div className="institutional-panel">
                <h2>Um projeto de extensão que nasceu em Varginha.</h2>
                <p>O projeto começou documentando o artesanato local. Hoje, o acervo reúne contribuições de artistas de diferentes localidades e áreas de atuação.</p>
              </div>
            </Window>
            <Window label="Acervo">
              <div className="institutional-panel">
                <h2>Obras e processos em muitas linguagens.</h2>
                <p>Da pintura à animação, da cerâmica à música, o acervo reúne práticas tradicionais e digitais e registra as técnicas e escolhas de quem cria.</p>
              </div>
            </Window>
            <Window label="Curadoria">
              <div className="institutional-panel">
                <h2>Autoria humana e publicação cuidadosa.</h2>
                <p>A equipe revisa as propostas antes de publicar. O acervo acolhe ferramentas digitais usadas no processo criativo e aplica diretrizes para proteger a autoria.</p>
                <Link className="button" href="/diretrizes">Ler diretrizes editoriais</Link>
              </div>
            </Window>
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
