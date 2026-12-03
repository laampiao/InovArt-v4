import { Footer } from "@/components/footer";
import credits from "@/public/models/arte/licenciados/creditos.json";

export const metadata = { title: "Créditos dos modelos 3D" };

export default function ModelCreditsPage() {
  return <main id="conteudo">
    <section className="section site-shell">
      <h1>Créditos dos modelos 3D</h1>
      <p>O vaso é um estudo preservado da versão anterior. Os demais arquivos são modelos de terceiros. O InovArt mantém a geometria original e ajusta o enquadramento no visualizador.</p>
      <ul>{credits.map((credit) => <li key={credit.key}>
        {credit.label} · {credit.author} · <a className="text-link" href={credit.source}>{credit.title}</a> · <a className="text-link" href={credit.license}>Licença</a>
      </li>)}</ul>
    </section>
    <Footer />
  </main>;
}
