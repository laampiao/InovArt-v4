import Link from "@/components/safe-link";
import { ArtistReviewQueue } from "@/components/artist-review-queue";

export const metadata = { title: "Publicações em avaliação" };

export default function PublicationQueuePage() {
  return <main className="section site-shell" id="conteudo">
    <h1>Publicações</h1>
    <p>Avalie novas obras, revisões e declarações de autoria. As denúncias enviadas pelo contato chegam à caixa de entrada administrativa.</p>
    <Link className="text-link" href="/contato?assunto=autoria#formulario-contato">Formulário de denúncias e correções</Link>
    <ArtistReviewQueue kind="works" />
  </main>;
}
