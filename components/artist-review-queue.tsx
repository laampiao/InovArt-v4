/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { adminRequest } from "@/lib/api-client";
import { CATEGORY_SELECTION } from "@/lib/archive";
import { categoryLabel, type Category } from "@/lib/artistic-taxonomy";
import { applicationProjection, revisionProjection, statusLabels, studioBucket, studioError, type Application, type WorkRevision } from "@/lib/artist-studio";
import { createClient } from "@/lib/supabase";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";

type Row = Application | WorkRevision;
const isProfile = (row: Row): row is Application => "user_id" in row;
const rowId = (row: Row) => isProfile(row) ? row.user_id : row.id;
const reviewState = (row: Row) => isProfile(row) && row.profile_review_status ? row.profile_review_status : row.status;
const displayName = (row: Row) => isProfile(row) ? row.pending_profile?.name ?? row.profile.name : row.content.title;

function Review({ row, admin, categories, after, close }: {
  row: Row; admin: boolean; categories: Map<string, Category>; after: (text: string) => Promise<void>; close: () => void;
}) {
  const profile = isProfile(row) ? row.pending_profile ?? row.profile : null;
  const work = isProfile(row) ? null : row.content;
  const [images, setImages] = useState<string[]>([]);
  const [imagesFailed, setImagesFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const feedback = useFormFeedback();
  const { errors, setFeedback } = feedback;
  const state = reviewState(row);

  useEffect(() => {
    let active = true;
    const paths = profile?.portrait_path ? [profile.portrait_path] : work?.image_paths ?? [];
    if (paths.length) createClient().storage.from(studioBucket).createSignedUrls(paths, 300).then(({ data, error }) => {
      if (!active) return;
      setImages((data ?? []).flatMap((image) => image.signedUrl ? [image.signedUrl] : []));
      setImagesFailed(Boolean(error) || (data ?? []).some((image) => !image.signedUrl));
    });
    return () => { active = false; };
  }, [profile, work]);

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget, values = new FormData(form);
    const decision = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (!decision) return;
    const note = String(values.get("notes") ?? "").trim();
    const legacy = String(values.get("legacy_id") ?? "").trim();
    const fields: Record<string, string> = {};
    if ((["changes_requested", "rejected", "suspended", "archived"].includes(decision) || (decision === "approved" && legacy)) && !note) fields.notes = "Informe o motivo da decisão.";
    if (decision === "approved" && !isProfile(row) && !values.has("reviewed")) fields.reviewed = "Confirme a revisão da declaração, dos direitos e do conteúdo.";
    if (decision === "approved" && profile && row.status === "pending" && profile.legacy_reference && !legacy) fields.legacy_id = "Selecione o identificador do perfil já verificado.";
    if (decision === "approved" && legacy && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(legacy)) fields.legacy_id = "Informe um ID de perfil válido.";
    if (decision === "approved" && legacy && !values.has("identity_verified")) fields.identity_verified = "Confirme que a identidade foi verificada por evidências independentes.";
    if (Object.keys(fields).length) return feedback.showErrors(form, fields);
    lock.current = true;
    setBusy(true);
    setFeedback({ kind: "progress", text: "Registrando a decisão…" });
    try {
      const action = isProfile(row) ? decision === "approved" ? "artist_approve" : "artist_review"
        : decision === "published" ? "work_publish" : "work_review";
      const result = await adminRequest<{ cleanup_pending?: boolean }>(action, {
        id: rowId(row), decision, notes: note, updated_at: row.updated_at,
        authorship_reviewed: values.has("reviewed"),
        legacy_id: decision === "approved" ? legacy || null : null, identity_verified: values.has("identity_verified"),
      });
      await after(result.cleanup_pending ? "Decisão registrada. A mídia antiga aguarda limpeza." : "Decisão editorial registrada.");
    } catch (error) { setFeedback({ kind: "error", text: studioError(error) }); }
    finally { lock.current = false; setBusy(false); }
  }

  const labels = (profile?.category_ids ?? work?.category_ids ?? []).flatMap((id) => {
    const category = categories.get(id);
    return category ? [categoryLabel(category, categories)] : [];
  });
  return <article className="window form-padding">
    <h2>{displayName(row) || "Solicitação"}</h2>
    <p>{statusLabels[state]}</p>
    <p className="preserve-lines">{profile?.bio ?? work?.description}</p>
    {profile?.city && <p>Cidade informada · {profile.city}</p>}
    {labels.length > 0 && <p>{labels.join(" · ")}</p>}
    {profile?.legacy_reference && <p>Perfil antigo indicado · {profile.legacy_reference}</p>}
    {work && <p>{work.authorship_confirmed && work.authorship_policy_version
      ? `Sem IA declarada · versão ${work.authorship_policy_version}` : "Declaração vigente ausente"}</p>}
    {row.review_note && <p className="preserve-lines">{row.review_note}</p>}
    {imagesFailed && <p role="alert">Algumas prévias privadas estão indisponíveis.</p>}
    {images.length > 0 && <div className="artist-preview-images">{images.map((url, index) => <img src={url} key={url} alt={`Anexo privado ${index + 1}`} referrerPolicy="no-referrer" />)}</div>}
    <form noValidate onSubmit={decide} onInput={(event) => feedback.clearField((event.target as HTMLInputElement).name)}>
      <fieldset className="form-grid form-reset" disabled={busy}>
        <div className="field full"><label htmlFor="review-decision-notes">Notas da decisão</label><textarea id="review-decision-notes" name="notes" maxLength={3000} {...errorProps(errors, "notes")} /><FieldError errors={errors} name="notes" /></div>
        {profile && admin && row.status === "pending" && <div className="field full">
          <label htmlFor="review-legacy">ID do perfil já existente (apenas para vinculação verificada)</label>
          <input id="review-legacy" name="legacy_id" {...errorProps(errors, "legacy_id")} />
          <FieldError errors={errors} name="legacy_id" />
          <label className="check-row"><input name="identity_verified" type="checkbox" {...errorProps(errors, "identity_verified")} /> Verifiquei a identidade por meio de evidências independentes</label>
          <FieldError errors={errors} name="identity_verified" />
        </div>}
        {work && state === "pending" && <div className="field full">
          <label className="check-row"><input name="reviewed" type="checkbox" {...errorProps(errors, "reviewed")} /> Revisei conteúdo, declaração de autoria e direitos de publicação</label>
          <FieldError errors={errors} name="reviewed" />
        </div>}
        <div className="actions full">
          {state === "pending" && <>
            <button className="button primary" value="approved">Aprovar</button>
            <button className="button" value="changes_requested">Solicitar correções</button>
            <button className="button" value="rejected">Rejeitar</button>
          </>}
          {work && state === "approved" && <button className="button primary" value="published">Publicar obra</button>}
          {work && (state === "published" || state === "approved") && <button className="button" value="archived">Retirar publicação ou aprovação</button>}
          {profile && admin && row.status === "approved" && <button className="button" value="suspended">Suspender conta</button>}
          {profile && admin && row.status === "suspended" && <button className="button" value="approved">Reativar conta</button>}
          <button className="button" type="button" onClick={close}>Fechar avaliação</button>
        </div>
      </fieldset>
      <FormMessage {...feedback} />
    </form>
  </article>;
}

export function ArtistReviewQueue({ kind }: { kind: "profiles" | "works" }) {
  const [entries, setEntries] = useState<Row[]>();
  const [dictionary, setDictionary] = useState(new Map<string, Category>());
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("active");
  const [selected, setSelected] = useState<Row>();
  const load = useCallback(async () => {
    setError("");
    const client = createClient();
    try {
      const query = kind === "profiles"
        ? client.from("artist_applications").select(applicationProjection).neq("status", "draft")
        : client.from("artist_work_revisions").select(revisionProjection).neq("status", "draft");
      const [rows, taxonomy, user] = await Promise.all([
        query.order("updated_at", { ascending: false }).limit(200),
        client.from("categories").select(CATEGORY_SELECTION),
        client.auth.getUser(),
      ]);
      if (rows.error || taxonomy.error || user.error) throw rows.error || taxonomy.error || user.error;
      setEntries(rows.data as unknown as Row[]);
      setDictionary(new Map((taxonomy.data as Category[]).map((category) => [category.id, category])));
      setAdmin(user.data.user?.app_metadata.role === "admin");
    } catch (error) { setError(studioError(error, "Não foi possível consultar a fila editorial.")); }
  }, [kind]);
  useEffect(() => { const timeout = setTimeout(() => void load(), 0); return () => clearTimeout(timeout); }, [load]);
  const active = kind === "profiles" ? ["pending", "changes_requested"] : ["pending", "changes_requested", "approved"];
  const visible = entries?.filter((row) => filter === "all" || active.includes(reviewState(row)));
  return <div>
    <label className="field">Exibir <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="active">Em avaliação</option><option value="all">Todos os registros</option></select></label>
    {error && <p role="alert">{error} <button className="button" onClick={() => void load()}>Tentar novamente</button></p>}
    {message && <p role="status" className="form-feedback--success">{message}</p>}
    {!entries && !error && <p role="status">Consultando fila…</p>}
    {visible?.length === 0 && <p>Nenhum registro neste filtro.</p>}
    <div className="artist-review-grid">{visible?.map((row) => <article key={rowId(row)} className="window form-padding">
      <h2>{displayName(row) || "Registro sem título"}</h2><p>{statusLabels[reviewState(row)]}</p>
      <button className="button" onClick={() => { setMessage(""); setSelected(row); }}>Abrir avaliação</button>
    </article>)}</div>
    {selected && <Review key={rowId(selected)} row={selected} admin={admin} categories={dictionary} close={() => setSelected(undefined)}
      after={async (text) => { setSelected(undefined); setMessage(text); await load(); }} />}
  </div>;
}
