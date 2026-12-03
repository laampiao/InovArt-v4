import Link from "@/components/safe-link";
import { ArtistAccountForm } from "@/components/artist-account-form";
import { Footer } from "@/components/footer";

export const metadata = { title: "Conta de artista" };

export default function AccountPage() {
  return <main id="conteudo">
    <section className="section grid-noise"><div className="site-shell">
      <div className="section-head"><h1>Conta de artista</h1><p>Acompanhe a avaliação do seu perfil e gerencie suas obras pelo painel.</p></div>
      <p><Link className="text-link" href="/painel-artista">Abrir o painel de artista</Link></p>
      <ArtistAccountForm />
    </div></section>
    <Footer />
  </main>;
}
