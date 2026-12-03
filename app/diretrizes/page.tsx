import Link from "@/components/safe-link";
import { Footer } from "@/components/footer";
import { AUTHORSHIP_POLICY_VERSION, authorshipStatement } from "@/supabase/functions/_shared/authorship";

export const metadata = { title: "Diretrizes de publicação" };

export default function GuidelinesPage() {
  return <main id="conteudo">
    <section className="section grid-noise"><div className="site-shell">
      <div className="section-head"><h1>Diretrizes de publicação</h1><p>O acervo reúne obras criadas por pessoas, com créditos e permissão de publicação.</p></div>
      <div className="window form-padding">
        <h2>Autoria e permissão</h2>
        <p>Envie obras próprias ou que você tem autorização para representar. Identifique as pessoas que colaboraram e registre na descrição os créditos de imagens, músicas, textos e demais materiais incorporados.</p>
        <h2>Criação sem inteligência artificial</h2>
        <p>A produção artística da obra deve ser humana em todas as etapas. A política proíbe geração integral ou parcial por IA, preenchimento generativo, referências visuais geradas por IA, escrita ou revisão generativa de conteúdo artístico e geração de músicas, vozes, modelos 3D, animações ou vídeos. A proibição também vale para conteúdo gerado que a pessoa redesenha, modifica ou incorpora à obra.</p>
        <p>Desenho, edição manual, modelagem 3D e produção musical em ferramentas digitais convencionais são permitidos quando o processo artístico ocorre sem IA. Ferramentas de IA podem auxiliar o desenvolvimento do software do InovArt. Essa aplicação se limita à plataforma.</p>
        <h2>Declaração por obra</h2>
        <p>{authorshipStatement}</p>
        <p className="muted">Versão vigente {AUTHORSHIP_POLICY_VERSION}</p>
        <h2>Revisão e correções</h2>
        <p>A equipe editorial verifica o processo informado, os créditos e a permissão de divulgação. Detectores automáticos, quando consultados, não constituem prova definitiva. A equipe pode solicitar esclarecimentos ou tomar decisões sobre fraude, violação de autoria, spam e incompatibilidade com as diretrizes.</p>
        <p>Ao comunicar um problema, inclua o endereço da obra e descreva sua relação com o material.</p>
        <div className="actions">
          <Link className="button primary" href="/participar">Como participar</Link>
          <Link className="button" href="/contato?assunto=autoria#formulario-contato">Comunicar problema de autoria</Link>
        </div>
      </div>
    </div></section>
    <Footer />
  </main>;
}
