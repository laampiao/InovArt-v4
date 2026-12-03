"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "@/components/safe-link";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";
import { TaxonomyField } from "@/components/taxonomy-field";
import type { Category } from "@/lib/artistic-taxonomy";
import { splitArtisticTerms } from "@/lib/artistic-terms";
import { parseBrlToCents, formatCentsForInput } from "@/lib/currency";
import type { FieldErrors } from "@/lib/form-feedback";
import {
  availabilityLabels, imageAccept, imageProblem, revisionProjection, saveStudioImage, statusLabels, studioError, studioRpc,
  type OwnedWork, type WorkRevision, type WorkValues,
} from "@/lib/artist-studio";
import { createClient } from "@/lib/supabase";
import { authorshipStatement } from "@/supabase/functions/_shared/authorship";

type Selection = { work?: OwnedWork; revision?: WorkRevision };
const editable = ["draft", "changes_requested", "rejected"];

function WorkEditor({ user, categories, selection, onSaved }: {
  user: string; categories: Category[]; selection: Selection; onSaved: (message: string) => Promise<void>;
}) {
  const { work, revision } = selection;
  const values = revision?.content ?? work ?? {};
  const [images, setImages] = useState(values.image_paths ?? []);
  const [keepCover, setKeepCover] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const revisionId = useRef(revision?.id ?? null);
  const uploads = useRef(new Map<string, string>());
  const feedback = useFormFeedback();
  const { errors, setFeedback } = feedback;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget, raw = new FormData(form);
    const submitting = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "draft";
    const field = (name: string) => String(raw.get(name) ?? "").trim();
    const data: WorkValues = {
      title: field("title"), description: field("description"), year: field("year") ? Number(field("year")) : null,
      category_ids: raw.getAll("category_ids").map(String),
      materials: splitArtisticTerms(raw.get("materials")), tools: splitArtisticTerms(raw.get("tools")),
      styles: splitArtisticTerms(raw.get("styles")), genres: splitArtisticTerms(raw.get("genres")),
      price_cents: parseBrlToCents(raw.get("price")), availability: (raw.get("availability") || values.availability || "available") as WorkValues["availability"],
      shipping_details: field("shipping_details"), authorship_confirmed: raw.has("authorship_confirmed"),
    };
    const files = raw.getAll("images").filter((file): file is File => file instanceof File && file.size > 0);
    const found: FieldErrors = {};
    if (submitting && data.title!.length < 2) found.title = "Informe o título da obra.";
    if (submitting && data.description!.length < 10) found.description = "Informe uma descrição com pelo menos 10 caracteres.";
    if (data.year !== null && (!Number.isInteger(data.year) || data.year! < 1900 || data.year! > 2100)) found.year = "Informe um ano entre 1900 e 2100.";
    if ((submitting && !data.category_ids!.length) || data.category_ids!.length > 20) found.category_ids = "Selecione de uma a 20 classificações artísticas.";
    if (data.price_cents === -1) found.price = "Informe um preço válido ou deixe em branco.";
    for (const key of ["materials", "tools", "styles", "genres"] as const)
      if (data[key]!.length > 15 || data[key]!.some((term) => term.length > 80)) found[key] = "Informe até 15 termos com até 80 caracteres cada.";
    if (submitting && !data.authorship_confirmed) found.authorship_confirmed = "Aceite a declaração de autoria.";
    if (submitting && !files.length && !images.length && !(keepCover && work?.cover_url)) found.images = "Adicione uma imagem da obra.";
    if (files.length + images.length > 5) found.images = "Adicione até cinco imagens da obra.";
    const badFile = files.find((file) => imageProblem(file));
    if (badFile) found.images = imageProblem(badFile);
    if (Object.keys(found).length) return feedback.showErrors(form, found);
    lock.current = true;
    setBusy(true);
    feedback.resetErrors();
    setFeedback({ kind: "progress", text: files.length ? "Preparando imagens privadas…" : "Salvando a obra…" });
    try {
      const paths = [...images];
      for (const file of files) {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        const path = uploads.current.get(key) || await saveStudioImage(user, file);
        uploads.current.set(key, path);
        if (!paths.includes(path)) paths.push(path);
      }
      revisionId.current = await studioRpc<string>("artist_save_work", {
        p_id: revisionId.current, p_work_id: work?.id ?? revision?.work_id ?? null, p_values: { ...data, image_paths: paths },
      });
      if (submitting) await studioRpc("artist_submit_work", { p_id: revisionId.current });
      await onSaved(submitting ? "Obra enviada para avaliação." : "Rascunho salvo.");
    } catch (error) { setFeedback({ kind: "error", text: studioError(error) }); }
    finally { setBusy(false); lock.current = false; }
  }
  return <form className="window form-padding" onSubmit={save} noValidate onInput={(event) => feedback.clearField((event.target as HTMLInputElement).name)}>
    <h3>{work || revision ? "Editar obra" : "Nova obra"}</h3>
    <fieldset className="form-grid form-reset" disabled={busy}>
      <div className="field"><label htmlFor="work-title">Título</label><input id="work-title" name="title" defaultValue={values.title} maxLength={160} {...errorProps(errors, "title")} /><FieldError errors={errors} name="title" /></div>
      <div className="field"><label htmlFor="work-year">Ano (opcional)</label><input id="work-year" name="year" type="number" defaultValue={values.year ?? ""} {...errorProps(errors, "year")} /><FieldError errors={errors} name="year" /></div>
      <div className="field full"><label htmlFor="work-description">Descrição e créditos</label><textarea id="work-description" name="description" defaultValue={values.description} maxLength={2000} {...errorProps(errors, "description")} /><FieldError errors={errors} name="description" /></div>
      <TaxonomyField categories={categories} name="category_ids" label="Classificação da obra" selected={values.category_ids} invalid={Boolean(errors.category_ids)} />
      <FieldError errors={errors} name="category_ids" />
      {([["materials", "Materiais"], ["tools", "Ferramentas"], ["styles", "Estilos"], ["genres", "Gêneros"]] as const).map(([key, label]) => <div key={key} className="field">
        <label htmlFor={`work-${key}`}>{label} (separados por vírgula)</label><input id={`work-${key}`} name={key} defaultValue={values[key]?.join(", ")} {...errorProps(errors, key)} />
        <FieldError errors={errors} name={key} />
      </div>)}
      {!work && <>
        <div className="field"><label htmlFor="work-initial-price">Preço em R$ (opcional)</label><input name="price" id="work-initial-price" inputMode="decimal" defaultValue={formatCentsForInput(values.price_cents)} {...errorProps(errors, "price")} /><FieldError errors={errors} name="price" /></div>
        <div className="field"><label htmlFor="work-initial-state">Disponibilidade</label><select id="work-initial-state" name="availability" defaultValue={values.availability || "available"}>{Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      </>}
      <div className="field full"><label htmlFor="work-shipping">Envio ou retirada</label><input id="work-shipping" name="shipping_details" defaultValue={values.shipping_details ?? ""} maxLength={500} /></div>
      <div className="field full">
        <label htmlFor="work-images">Imagens da obra</label><input id="work-images" name="images" type="file" multiple accept={imageAccept} {...errorProps(errors, "images")} />
        <small>Até cinco originais de 25 MB. Novas imagens substituem a galeria pública após aprovação.</small>
        {work?.cover_url && <label className="check-row"><input type="checkbox" checked={keepCover} onChange={(event) => setKeepCover(event.target.checked)} /> Manter a galeria atual se eu não enviar imagens novas</label>}
        {images.map((path, index) => <button className="button" key={path} type="button" onClick={() => setImages(images.filter((value) => value !== path))}>Remover imagem privada {index + 1}</button>)}
        <FieldError errors={errors} name="images" />
      </div>
      <div className="field full">
        <label className="check-row"><input name="authorship_confirmed" type="checkbox" defaultChecked={values.authorship_confirmed} {...errorProps(errors, "authorship_confirmed")} /> {authorshipStatement}</label>
        <Link className="text-link" href="/diretrizes">Ler as diretrizes</Link>
        <FieldError errors={errors} name="authorship_confirmed" />
      </div>
      <div className="actions full"><button className="button primary" value="submit">{busy ? "Salvando…" : "Enviar para avaliação"}</button><button className="button" value="draft">Salvar rascunho</button></div>
    </fieldset>
    <FormMessage {...feedback} />
  </form>;
}

function WorkCommerce({ work, onSaved }: { work: OwnedWork; onSaved: (text: string) => Promise<void> }) {
  const feedback = useFormFeedback();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const raw = new FormData(event.currentTarget), price = parseBrlToCents(raw.get("price"));
    if (price === -1) return feedback.showErrors(event.currentTarget, { price: "Informe um preço válido ou deixe em branco." });
    lock.current = true;
    setBusy(true);
    try {
      await studioRpc("artist_update_work_commerce", { p_work_id: work.id, p_price_cents: price, p_availability: raw.get("availability") });
      await onSaved("Preço e disponibilidade atualizados.");
    } catch (error) { feedback.setFeedback({ kind: "error", text: studioError(error) }); }
    finally { lock.current = false; setBusy(false); }
  }
  return <form onSubmit={save} noValidate onInput={() => feedback.clearField("price")}>
    <fieldset className="form-grid form-reset" disabled={busy}>
      <div className="field"><label htmlFor={`price-${work.id}`}>Preço em R$</label><input id={`price-${work.id}`} name="price" defaultValue={formatCentsForInput(work.price_cents)} inputMode="decimal" {...errorProps(feedback.errors, "price")} /><FieldError errors={feedback.errors} name="price" /></div>
      <div className="field"><label htmlFor={`availability-${work.id}`}>Disponibilidade</label><select id={`availability-${work.id}`} name="availability" defaultValue={work.availability ?? "available"}>{Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      <button className="button full">{busy ? "Atualizando…" : "Atualizar preço e disponibilidade"}</button>
    </fieldset>
    {busy && <p role="status">Salvando alterações…</p>}<FormMessage {...feedback} />
  </form>;
}

export function ArtistWorks({ user, categories }: { user: string; categories: Category[] }) {
  const [data, setData] = useState<{ works: OwnedWork[]; revisions: WorkRevision[] }>();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{ id: string; action: "archived" | "deleted" | "discard" }>();
  const load = useCallback(async () => {
    setError("");
    try {
      const [works, revisions] = await Promise.all([
        studioRpc<OwnedWork[]>("artist_owned_works"),
        createClient().from("artist_work_revisions").select(revisionProjection).order("updated_at", { ascending: false }),
      ]);
      if (revisions.error) throw revisions.error;
      setData({ works, revisions: revisions.data as unknown as WorkRevision[] });
    } catch (error) { setError(studioError(error, "Não foi possível consultar as obras.")); }
  }, []);
  useEffect(() => { const timeout = setTimeout(() => void load(), 0); return () => clearTimeout(timeout); }, [load]);
  async function confirm() {
    if (!confirmation || busy) return;
    setBusy(true);
    setError(""); setSuccess("");
    try {
      if (confirmation.action === "discard") await studioRpc("artist_discard_work_revision", { p_id: confirmation.id, p_confirmed: true });
      else await studioRpc("artist_withdraw_work", { p_work_id: confirmation.id, p_action: confirmation.action, p_confirmed: true });
      setConfirmation(undefined); setSelection(null);
      setSuccess("Obra ou revisão retirada.");
      await load();
    } catch (error) { setError(studioError(error)); }
    finally { setBusy(false); }
  }

  return <section className="window form-padding">
    <h2>Minhas obras</h2>
    {error && <p role="alert">{error} <button type="button" className="button" onClick={() => void load()}>Tentar novamente</button></p>}
    {success && <p role="status" className="form-feedback--success">{success}</p>}
    {!data && !error && <p role="status">Consultando obras…</p>}
    {data && <button type="button" className="button primary" onClick={() => setSelection({})}>Criar obra</button>}
    {selection && <div>
      <WorkEditor key={selection.revision?.id || selection.work?.id || "new"} {...{ user, categories, selection }} onSaved={async (message) => { setSelection(null); setSuccess(message); await load(); }} />
      <button className="button" type="button" onClick={() => setSelection(null)}>Fechar edição</button>
    </div>}
    {data && <><h3>Obras do catálogo</h3>
      {!data.works.length && <p>Você ainda não tem obras no catálogo.</p>}
      <div className="artist-work-grid">{data.works.map((work) => {
        const active = data.revisions.find((revision) => revision.work_id === work.id && ["draft", "pending", "changes_requested", "approved"].includes(revision.status));
        return <article className="window form-padding" key={work.id}>
          <h4>{work.title}</h4><p>{statusLabels[work.status]} · {availabilityLabels[work.availability ?? "available"]}</p>
          {work.status === "published" && <Link className="text-link" href={`/trabalhos/${work.slug}`}>Abrir publicação</Link>}
          <WorkCommerce work={work} onSaved={async (text) => { setSuccess(text); await load(); }} />
          <div className="actions">
            {(!active || editable.includes(active.status)) && <button className="button" type="button" onClick={() => setSelection({ work, revision: active })}>Editar conteúdo</button>}
            {work.status !== "archived" && <button className="button" type="button" onClick={() => setConfirmation({ id: work.id, action: "archived" })}>Arquivar</button>}
            <button className="button" type="button" onClick={() => setConfirmation({ id: work.id, action: "deleted" })}>Excluir</button>
          </div>
        </article>;
      })}</div>
      <h3>Revisões de obras</h3>
      <div className="artist-work-grid">{data.revisions.map((revision) => <article className="window form-padding" key={revision.id}>
        <h4>{revision.content.title || "Revisão sem título"}</h4><p>{statusLabels[revision.status]}</p>
        {revision.review_note && <p className="preserve-lines">{revision.review_note}</p>}
        {editable.includes(revision.status) && <button className="button" type="button" onClick={() => setSelection({ revision, work: data.works.find((work) => work.id === revision.work_id) })}>Reabrir revisão</button>}
        {["draft", "pending", "changes_requested", "approved", "rejected"].includes(revision.status) &&
          <button className="button" type="button" onClick={() => setConfirmation({ id: revision.id, action: "discard" })}>Descartar revisão</button>}
      </article>)}</div>
    </>}
    {confirmation && <div className="window form-padding" role="alert">
      <h3>Confirmar retirada?</h3>
      <p>{confirmation.action === "discard" ? "O rascunho ou a revisão será descartado." : "A obra sairá do acervo público imediatamente."}</p>
      <div className="actions"><button className="button primary" disabled={busy} onClick={() => void confirm()}>{busy ? "Retirando…" : "Confirmar retirada"}</button><button className="button" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancelar</button></div>
    </div>}
  </section>;
}
