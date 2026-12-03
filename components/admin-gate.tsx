"use client";

import Link from "./safe-link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { createClient, supabaseConfigured } from "@/lib/supabase";
import { AdminShell } from "./admin-shell";

export function AdminGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [access, setAccess] = useState<"loading" | "admin" | "editor" | "denied">("loading");
  useEffect(() => {
    if (!supabaseConfigured) return;
    const client = createClient();
    let active = true;
    const check = () => client.auth.getUser().then(({ data }) => {
      if (!active) return;
      const role = data.user?.app_metadata.role;
      setAccess(data.user?.email_confirmed_at && (role === "admin" || role === "editor") ? role : "denied");
    }, () => { if (active) setAccess("denied"); });
    void check();
    const { data: { subscription } } = client.auth.onAuthStateChange(() => { setTimeout(() => void check(), 0); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  if (path === "/admin/login") return children;
  if (!supabaseConfigured) return <main id="conteudo" className="section site-shell"><p role="alert">Configure o Supabase da V4 para abrir a área editorial.</p></main>;
  if (access === "loading") return <main id="conteudo" className="section site-shell"><p role="status">Verificando acesso editorial…</p></main>;
  if (access === "denied") return <main id="conteudo" className="section site-shell">
    <h1>Acesso editorial</h1><p>Entre com uma identidade credenciada.</p><Link className="button primary" href="/admin/login">Entrar</Link>
  </main>;
  const editorRoute = path === "/admin/usuarios" || path === "/admin/publicacoes";
  if (access === "editor" && !editorRoute) return <AdminShell editorOnly><main id="conteudo" className="section site-shell">
    <h1>Área editorial</h1><p>Acesse suas filas de avaliação na navegação.</p>
  </main></AdminShell>;
  return <AdminShell editorOnly={access === "editor"}>{children}</AdminShell>;
}
