/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "./safe-link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import { adminRequest } from "@/lib/api-client";
import { CATEGORY_SELECTION } from "@/lib/archive";
import { categoryLabel, type Category } from "@/lib/artistic-taxonomy";
import { formatBrlFromCents } from "@/lib/currency";
import { authorshipDeclarations } from "@/supabase/functions/_shared/authorship";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ProposedWork = {
  id: string; title: string; description: string; materials: string[]; tools: string[]; styles: string[]; genres: string[];
  price_cents: number | null; shipping_details: string | null; image_paths: string[]; category_ids: string[];
  authorship: string | null; authorship_policy_version: string | null; assistance_notes: string | null;
};
type Entry = {
  id: string; name: string; craft: string; city: string | null; bio: string;
  email: string; phone: string; instagram: string; website_url: string | null; whatsapp: string | null;
  category_ids: string[]; portrait_path: string | null; reviewer_notes: string | null;
  status: string; submission_works: ProposedWork[];
};

export function SubmissionReview({ id }: { id: string }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("Abrindo proposta…");
  const [notes, setNotes] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingDecision, setPendingDecision] = useState<"approved" | "rejected" | null>(null);

  useEffect(() => {
    let active = true;
    const client = createClient();
    Promise.all([
      client.from("artisan_submissions").select("*,submission_works(*)").eq("id", id).maybeSingle(),
      client.from("categories").select(CATEGORY_SELECTION),
    ]).then(async ([proposal, taxonomy]) => {
      if (!active) return;
      if (proposal.error || !proposal.data || taxonomy.error) {
        setMessage("Não foi possível carregar a proposta ou a classificação.");
        return;
      }
      const item = proposal.data as Entry;
      setEntry(item);
      setCategories((taxonomy.data ?? []) as Category[]);
      setNotes(item.reviewer_notes || "");
      setReviewed(false);
      setMessage("");
      const paths = [item.portrait_path, ...item.submission_works.flatMap((work) => work.image_paths)]
        .filter((path): path is string => Boolean(path));
      if (paths.length) {
        const { data: signed, error } = await client.storage.from("submission-media").createSignedUrls(paths, 600);
        if (!active) return;
        if (error) setMessage("Não foi possível abrir todas as imagens para revisão.");
        setImages(Object.fromEntries((signed || []).filter((item) => item.path && item.signedUrl)
          .map((item) => [item.path!, item.signedUrl!])));
      }
    });
    return () => { active = false; };
  }, [id]);

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  function terms(ids: string[]) {
    return ids.flatMap((id) => {
      const category = categoryMap.get(id);
      return category ? [categoryLabel(category, categoryMap)] : [];
    }).join(" · ");
  }

  async function decide(status: string) {
    if (!entry) return;
    setBusy(true);
    setMessage("Salvando decisão…");
    try {
      const result = await adminRequest<{ artisan_id?: string } & Record<string, unknown>>("review", {
        id, status, notes, authorship_reviewed: reviewed,
      });
      setEntry({ ...entry, status });
      setDraft(result.artisan_id || "");
      setMessage(status === "approved" ? "Aprovada. O perfil e as obras foram criados como rascunhos." : "Decisão editorial salva.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
      setPendingDecision(null);
    }
  }

  return (
    <div>
      <Link className="text-link" href="/admin/submissoes">Voltar à fila</Link>
      <p className="status" role="status">{message}</p>
      {entry && <>
        <header>
          <span className="chip">{entry.status}</span>
          <h1>{entry.name}</h1>
          <p className="eyebrow">{terms(entry.category_ids) || entry.craft}</p>
          <p className="preserve-lines">{entry.bio}</p>
          {entry.city && <p>Cidade informada para publicação · {entry.city}</p>}
          <dl className="submission-work-meta">
            {[
              ["E-mail", entry.email], ["Telefone", entry.phone], ["Instagram", entry.instagram],
              ["Site ou portfólio", entry.website_url], ["WhatsApp", entry.whatsapp],
            ].filter(([, value]) => Boolean(value)).map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            )}
          </dl>
        </header>

        <div className="admin-list">
          {entry.submission_works.map((work) => {
            const declaration = authorshipDeclarations.find((item) => item.value === work.authorship);
            return <article key={work.id} className="window form-padding">
              <h2>{work.title}</h2>
              <p className="preserve-lines">{work.description}</p>
              <dl className="submission-work-meta">
                <div><dt>Classificação</dt><dd>{terms(work.category_ids) || "A definir na curadoria"}</dd></div>
                <div><dt>Autoria declarada</dt><dd>{declaration?.label || "Proposta anterior à declaração de autoria"}</dd></div>
                {work.authorship_policy_version && <div><dt>Versão das diretrizes</dt><dd>{work.authorship_policy_version}</dd></div>}
                {work.assistance_notes && <div><dt>Assistência declarada</dt><dd className="preserve-lines">{work.assistance_notes}</dd></div>}
                {[
                  ["Materiais", work.materials], ["Ferramentas", work.tools], ["Estilos", work.styles], ["Gêneros", work.genres],
                ].map(([label, values]) => Array.isArray(values) && values.length > 0 &&
                  <div key={String(label)}><dt>{label}</dt><dd>{values.join(" · ")}</dd></div>
                )}
                <div><dt>Preço</dt><dd>{formatBrlFromCents(work.price_cents)}</dd></div>
                <div><dt>Envio / retirada</dt><dd>{work.shipping_details || "A combinar"}</dd></div>
              </dl>
              <div className="media-gallery">{work.image_paths.filter((path) => images[path]).map((path, index) =>
                <img key={path} src={images[path]} alt={`${work.title}, imagem ${index + 1}`} loading="lazy" decoding="async" />
              )}</div>
            </article>;
          })}
        </div>
        {entry.portrait_path && images[entry.portrait_path] &&
          <img className="artist-portrait" src={images[entry.portrait_path]} alt="Retrato enviado para avaliação" decoding="async" />}
        <div className="field section-action">
          <label htmlFor="review-notes">Notas editoriais internas</label>
          <textarea id="review-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={3000} />
        </div>
        {entry.status !== "approved" && <label className="check-row">
          <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
          Revisei a autoria humana, os créditos e a permissão de divulgação das obras.
        </label>}
        <div className="actions">
          {entry.status !== "approved" ? <>
            <button className="button" disabled={busy} onClick={() => decide("under_review")}>Marcar em revisão</button>
            <button className="button primary" disabled={busy || !reviewed} onClick={() => setPendingDecision("approved")}>Aprovar e criar rascunhos</button>
            <button className="button" disabled={busy} onClick={() => setPendingDecision("rejected")}>Recusar proposta</button>
          </> : <Link href="/admin/artesaos" className="button primary">{draft ? "Abrir rascunhos" : "Gerenciar perfil aprovado"}</Link>}
        </div>

        <AlertDialog open={Boolean(pendingDecision)} onOpenChange={(open) => { if (!open && !busy) setPendingDecision(null); }}>
          <AlertDialogContent className="window editorial-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>{pendingDecision === "approved" ? "Aprovar esta proposta?" : "Recusar esta proposta?"}</AlertDialogTitle>
              <AlertDialogDescription>
                {pendingDecision === "approved"
                  ? "O perfil e as obras serão criados como rascunhos e poderão ser ajustados antes da publicação."
                  : "A decisão ficará no histórico editorial e os materiais enviados continuarão privados."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="button" disabled={busy}>Cancelar</AlertDialogCancel>
              <AlertDialogAction className={pendingDecision === "approved" ? "button primary" : "button"} disabled={busy}
                onClick={() => { if (pendingDecision) void decide(pendingDecision); }}>
                {busy ? "Salvando…" : "Confirmar decisão"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>}
    </div>
  );
}
