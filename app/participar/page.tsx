import Link from "@/components/safe-link";
import { Footer } from "@/components/footer";

export const metadata = { title: "Participar" };

export default function ParticipatePage() {
  return <main id="conteudo">
    <section className="section grid-noise"><div className="site-shell">
      <div className="section-head"><h1>Compartilhe seu trabalho</h1><p>O InovArt recebe artistas de diferentes localidades e linguagens. Inscreva seu perfil e acompanhe a avaliação na sua conta.</p></div>
      <div className="window form-padding">
        <h2>Como participar</h2>
        <ol>
          <li>Crie sua conta e confirme o endereço de e-mail.</li>
          <li>Preencha as informações do perfil e envie a solicitação para a equipe.</li>
          <li>Após a aprovação do perfil, envie suas obras para avaliação editorial pelo painel.</li>
        </ol>
        <p>Leia as <Link href="/diretrizes" className="text-link">diretrizes de publicação</Link> e a declaração de criação humana sem IA antes de enviar uma obra.</p>
        <div className="actions">
          <Link href="/conta" className="button primary">Entrar ou criar conta</Link>
          <Link href="/painel-artista" className="button">Abrir painel de artista</Link>
        </div>
      </div>
    </div></section>
    <Footer />
  </main>;
}
