import { ArtistAccountForm } from "@/components/artist-account-form";

export const metadata = { title: "Alterar senha" };

export default function PasswordPage() {
  return <main id="conteudo" className="section site-shell">
    <h1>Alterar senha</h1>
    <ArtistAccountForm change />
  </main>;
}
