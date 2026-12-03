import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { WebMcp } from "@/components/webmcp";
import "./globals.css";
import "./refinements.css";
import "./form-and-footer-overrides.css";
import "./functional-forms.css";
export const metadata: Metadata = {
  metadataBase: process.env.SITE_ORIGIN ? new URL(process.env.SITE_ORIGIN) : undefined,
  title: { default: "InovArt - Acervo de arte", template: "%s - InovArt" },
  description: "Acervo digital de obras, artistas e processos criativos em linguagens tradicionais e digitais.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
        <SiteHeader />
        {children}
        <WebMcp />
      </body>
    </html>
  );
}
