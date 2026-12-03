import { Footer } from "@/components/footer";
import { LiveArchive } from "@/components/live-archive";

export const metadata = { title: "Obras" };

export default function Page() {
  return (
    <main id="conteudo">
      <section className="section grid-noise">
        <div className="site-shell">
          <div className="section-head">
            <h1>Obras.</h1>
            <p>Explore o acervo por linguagem artística, técnica ou tema e descubra quem criou cada obra.</p>
          </div>
          <LiveArchive kind="works" />
        </div>
      </section>
      <Footer />
    </main>
  );
}
