"use client";

import { useRef, useState, type FormEvent } from "react";
import { TaxonomyField } from "@/components/taxonomy-field";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";
import type { Category } from "@/lib/artistic-taxonomy";
import { channels, imageAccept, imageProblem, saveStudioImage, studioError, studioRpc, type Application, type Profile } from "@/lib/artist-studio";
import { contactWhatsApp, contactWebsite } from "@/supabase/functions/_shared/contact-channels";
import type { FieldErrors } from "@/lib/form-feedback";

export function ArtistProfileForm({ application, categories, user, email, onSaved }: {
  application: Application | null; categories: Category[]; user: string; email: string; onSaved: (value: Application, notice: string) => void;
}) {
  const profile = application?.pending_profile ?? application?.profile ?? {};
  const approved = application?.status === "approved";
  const feedback = useFormFeedback();
  const { errors, setFeedback } = feedback;
  const lock = useRef(false);
  const uploaded = useRef<{ file: File; path: string }>(undefined);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget;
    const submit = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "draft";
    const input = new FormData(form);
    const value = (name: string) => String(input.get(name) ?? "").trim();
    const values: Profile = {
      name: value("name"), bio: value("bio"), city: value("city"),
      legacy_reference: value("legacy_reference"), category_ids: input.getAll("category_ids").map(String),
      portrait_path: profile.portrait_path,
    };
    const fields: FieldErrors = {};
    if (submit && values.name!.length < 2) fields.name = "Informe seu nome artístico.";
    if (submit && values.bio!.length < 40) fields.bio = "Informe uma biografia com pelo menos 40 caracteres.";
    if (submit && !values.category_ids!.length) fields.category_ids = categories.length
      ? "Selecione pelo menos uma área ou especialidade artística." : "As classificações estão indisponíveis neste ambiente.";
    if (values.category_ids!.length > 20) fields.category_ids = "Selecione até 20 classificações.";
    const contactEmail = value("email"), website = value("website_url"), whatsapp = value("whatsapp");
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) fields.email = "Informe um endereço de e-mail válido.";
    if (website && !contactWebsite(website)) fields.website_url = "Informe um endereço HTTPS válido.";
    if (whatsapp && !contactWhatsApp(whatsapp)) fields.whatsapp = "Informe o WhatsApp com DDI e DDD.";
    for (const [key, , consent] of channels) {
      values[key] = value(key);
      values[consent] = input.has(consent);
    }
    const selected = input.get("portrait");
    const file = selected instanceof File && selected.size ? selected : null;
    if (file && imageProblem(file)) fields.portrait = imageProblem(file);
    if (Object.keys(fields).length) return feedback.showErrors(form, fields);
    lock.current = true;
    setBusy(true);
    feedback.resetErrors();
    setFeedback({ kind: "progress", text: "Salvando o perfil…" });
    try {
      if (file) {
        if (uploaded.current?.file !== file) uploaded.current = { file, path: await saveStudioImage(user, file) };
        values.portrait_path = uploaded.current.path;
      }
      const saved = await studioRpc<Application>("artist_save_profile", { p_profile: values, p_submit: submit });
      onSaved(saved, submit ? "Perfil enviado ou atualizado." : "Rascunho salvo.");
    } catch (error) { setFeedback({ kind: "error", text: studioError(error) }); }
    finally { lock.current = false; setBusy(false); }
  }
  const fields = [
    ["name", "Nome artístico", 120, profile.name],
    ["city", "Cidade (opcional)", 120, profile.city],
    ...(!approved ? [["legacy_reference", "Endereço de um perfil existente no InovArt (opcional)", 250, profile.legacy_reference] as const] : []),
  ] as const;
  return <form onSubmit={save} noValidate onInput={(event) => feedback.clearField((event.target as HTMLInputElement).name)}>
    <fieldset className="form-grid form-reset" disabled={busy}>
      {fields.map(([name, label, limit, current]) => <div className="field" key={name}>
        <label htmlFor={`artist-${name}`}>{label}</label>
        <input id={`artist-${name}`} name={name} defaultValue={current ?? ""} maxLength={limit} {...errorProps(errors, name)} />
        <FieldError errors={errors} name={name} />
      </div>)}
      <div className="field full">
        <label htmlFor="artist-bio">Biografia</label>
        <textarea id="artist-bio" name="bio" maxLength={3000} defaultValue={profile.bio ?? ""} {...errorProps(errors, "bio")} />
        <FieldError errors={errors} name="bio" />
      </div>
      <div className="field full">
        <label htmlFor="artist-portrait">Fotografia de perfil (opcional)</label>
        <input id="artist-portrait" name="portrait" type="file" accept={imageAccept} {...errorProps(errors, "portrait")} />
        <small>{profile.portrait_path ? "Uma imagem já foi enviada. Escolha outra para substituí-la." : "Original JPEG, PNG ou WebP de até 25 MB."}</small>
        <FieldError errors={errors} name="portrait" />
      </div>
      <TaxonomyField categories={categories} name="category_ids" label="Áreas e especialidades artísticas" selected={profile.category_ids} invalid={Boolean(errors.category_ids)} />
      <FieldError errors={errors} name="category_ids" />
      <fieldset className="form-grid full work-fieldset">
        <legend>Contatos opcionais</legend>
        {channels.map(([name, label, consent, type]) => <div className="field" key={name}>
          <label htmlFor={`artist-${name}`}>{label}</label>
          <input id={`artist-${name}`} name={name} type={type} defaultValue={profile[name] ?? (name === "email" ? email : "")}
            maxLength={name === "website_url" ? 500 : name === "email" ? 254 : name === "instagram" ? 100 : 35} {...errorProps(errors, name)} />
          <FieldError errors={errors} name={name} />
          <label className="check-row"><input name={consent} type="checkbox" defaultChecked={profile[consent]} /> Autorizo a divulgação deste canal</label>
        </div>)}
      </fieldset>
      {approved && <p className="full">Nome e fotografia novos passam por avaliação. As demais alterações e a retirada de consentimentos são aplicadas ao salvar o perfil.</p>}
      <div className="actions full">
        <button className="button primary" type="submit" value="submit">{busy ? "Salvando…" : approved ? "Salvar perfil" : "Enviar para avaliação"}</button>
        {!approved && <button className="button" type="submit" value="draft">Salvar rascunho</button>}
      </div>
    </fieldset>
    <FormMessage {...feedback} />
  </form>;
}
