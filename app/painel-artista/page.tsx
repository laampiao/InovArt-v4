import { ArtistDashboard } from "@/components/artist-dashboard";
import { Footer } from "@/components/footer";

export const metadata = { title: "Painel do artista" };

export default function ArtistDashboardPage() {
  return <main id="conteudo">
    <section className="section grid-noise"><div className="site-shell">
      <div className="section-head"><h1>Painel do artista</h1><p>Acompanhe seu perfil e o andamento das suas obras.</p></div>
      <ArtistDashboard />
    </div></section>
    <Footer />
  </main>;
}
