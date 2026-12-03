import { ContactForm } from "@/components/contact-form";
import { Footer } from "@/components/footer";
import Link from "@/components/safe-link";

export const metadata = { title: "Contato" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ assunto?: string | string[] }>;
}) {
  const { assunto } = await searchParams;
  return (
    <main id="conteudo">
      <section className="section grid-noise">
        <div className="site-shell">
          <div className="section-head">
            <h1>Contato.</h1>
            <p>Fale com a equipe do InovArt sobre parcerias, imprensa, dúvidas de participação ou correções no acervo.</p>
          </div>

          <div className="contact-layout">
            <div className="contact-topics">
              <div>
                <h2>Correções e questões de autoria</h2>
                <p>Inclua o endereço da página e descreva o que precisa ser corrigido ou revisado.</p>
                <Link className="text-link" href="/contato?assunto=autoria#formulario-contato">Enviar uma solicitação de revisão</Link>
              </div>
              <div>
                <h2>Envio de obras</h2>
                <p>Use o formulário de participação para apresentar seu trabalho à curadoria.</p>
                <Link className="button" href="/participar">Acessar formulário de participação</Link>
              </div>
              <div>
                <h2>Contato com artistas</h2>
                <p>Consulte os canais que cada artista autorizou divulgar no perfil.</p>
                <Link className="button" href="/artesaos">Consultar artistas</Link>
              </div>
            </div>
            <ContactForm defaultSubject={assunto === "autoria" ? "Revisão de autoria ou direitos" : ""} />
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
