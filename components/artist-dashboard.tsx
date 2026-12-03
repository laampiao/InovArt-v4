"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "@/components/safe-link";
import { ArtistProfileForm } from "@/components/artist-profile-form";
import { ArtistWorks } from "@/components/artist-works";
import { CATEGORY_SELECTION } from "@/lib/archive";
import type { Category } from "@/lib/artistic-taxonomy";
import { applicationProjection, studioError, statusLabels, type Application } from "@/lib/artist-studio";
import { createClient } from "@/lib/supabase";

type Dashboard = { user: string; email: string; application: Application | null; categories: Category[]; slug?: string };

export function ArtistDashboard() {
  const [page, setPage] = useState<Dashboard | "guest" | null>(null);
  const [error, setError] = useState("");
  const [exit, setExit] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const client = createClient();
      const { data: { user }, error } = await client.auth.getUser();
      if (!user) {
        if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) throw error;
        setPage("guest");
        return;
      }
      const [application, taxonomy] = await Promise.all([
        client.from("artist_applications").select(applicationProjection).eq("user_id", user.id).maybeSingle(),
        client.from("categories").select(CATEGORY_SELECTION),
      ]);
      if (application.error || taxonomy.error) throw application.error || taxonomy.error;
      const own = application.data as Application | null;
      const publicProfile = own?.artist_id
        ? await client.from("artisans").select("slug").eq("id", own.artist_id).eq("status", "published").maybeSingle()
        : null;
      setPage({ user: user.id, email: user.email ?? "", application: own, categories: taxonomy.data as Category[], slug: publicProfile?.data?.slug });
    } catch (error) { setError(studioError(error, "Não foi possível abrir o painel.")); }
  }, []);
  useEffect(() => { const timeout = setTimeout(() => void load(), 0); return () => clearTimeout(timeout); }, [load]);

  async function signOut() {
    setExit(true);
    const { error } = await createClient().auth.signOut({ scope: "local" });
    if (error) {
      setExit(false);
      setError("Não foi possível encerrar a sessão. Tente novamente.");
      return;
    }
    location.replace("/conta");
  }

  if (page === "guest") return <div className="window form-padding">
    <p>Entre com sua conta para consultar seu perfil e suas obras.</p>
    <Link className="button primary" href="/conta">Entrar ou criar conta</Link>
  </div>;
  if (!page) return error ? <div role="alert"><p>{error}</p><button className="button" onClick={() => void load()}>Tentar novamente</button></div>
    : <p role="status">Consultando sua conta…</p>;

  const { application, user, email, categories } = page;
  const status = application?.status;
  return <div className="artist-dashboard">
    <div className="actions">
      <Link href="/conta/senha" className="button">Alterar senha</Link>
      <button className="button" type="button" disabled={exit} onClick={() => void signOut()}>{exit ? "Encerrando…" : "Sair"}</button>
      {page.slug && <Link className="button" href={`/artesaos/${page.slug}`}>Ver meu perfil público</Link>}
    </div>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status" className="form-feedback--success">{message}</p>}
    <section className="window form-padding">
      <h2>Seu perfil</h2>
      <p role="status">{status ? statusLabels[status] : "Preencha seu perfil para começar."}</p>
      {application?.profile_review_status && <p>Revisão de identidade · {statusLabels[application.profile_review_status]}</p>}
      {application?.review_note && <p className="preserve-lines">{application.review_note}</p>}
      {status === "pending" ? <p>A curadoria está avaliando sua solicitação.</p>
        : status === "suspended" ? <p>Para esclarecer a decisão, fale com a <Link className="text-link" href="/contato">equipe do InovArt</Link>.</p>
        : <ArtistProfileForm key={application?.updated_at || user} application={application} categories={categories} user={user} email={email}
          onSaved={(saved, notice) => { setPage({ ...page, application: saved }); setMessage(notice); }} />}
    </section>
    {status === "approved" && <ArtistWorks user={user} categories={categories} />}
  </div>;
}
