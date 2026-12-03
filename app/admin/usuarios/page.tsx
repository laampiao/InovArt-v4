import { ArtistReviewQueue } from "@/components/artist-review-queue";

export const metadata = { title: "Usuários e artistas" };

export default function ArtistQueuePage() {
  return <main className="section site-shell" id="conteudo">
    <h1>Usuários e artistas</h1>
    <p>Avalie solicitações de perfil e acompanhe as contas já analisadas.</p>
    <ArtistReviewQueue kind="profiles" />
  </main>;
}
