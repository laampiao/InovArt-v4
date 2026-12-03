"use client";

import { useRef, useState, type FormEvent } from "react";
import { contactSchema } from "@/lib/validation";
import { collectFieldErrors } from "@/lib/form-feedback";
import { apiRequest } from "@/lib/api-client";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";

export function ContactForm({ defaultSubject = "" }: { defaultSubject?: string }) {
  const feedback = useFormFeedback();
  const formRef = useRef<HTMLFormElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const { errors, showErrors, setFeedback } = feedback;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    const parsed = contactSchema.safeParse(Object.fromEntries(input));
    if (!parsed.success) {
      showErrors(form, collectFieldErrors(parsed.error.issues, (path) => String(path[0])));
      return;
    }
    lock.current = true;
    setBusy(true);
    feedback.resetErrors();
    setFeedback({ kind: "progress", text: "Enviando a mensagem…" });
    try {
      const result = await apiRequest<{ received?: boolean }>("/api/contact", { ...parsed.data, website: input.get("website") || "" });
      if (result.received !== true) throw new Error("O serviço não confirmou o recebimento. Tente novamente.");
      form.reset();
      setFeedback({ kind: "success", text: "Mensagem recebida pela equipe do InovArt." });
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error ? error.message : "Não foi possível enviar a mensagem." });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <form ref={formRef} id="formulario-contato" className="window" onSubmit={submit} noValidate onInput={event => feedback.clearField((event.target as HTMLInputElement).name)}>
    <fieldset className="form-grid form-padding form-reset" disabled={busy}>
      <legend>Enviar mensagem</legend>
      <div className="field">
        <label htmlFor="contact-name">Nome *</label>
        <input id="contact-name" name="name" maxLength={120} required autoComplete="name" {...errorProps(errors, "name")} />
        <FieldError errors={errors} name="name" />
      </div>
      <div className="field">
        <label htmlFor="contact-email">E-mail *</label>
        <input id="contact-email" name="email" type="email" maxLength={254} required autoComplete="email" {...errorProps(errors, "email")} />
        <FieldError errors={errors} name="email" />
      </div>
      <div className="field full">
        <label htmlFor="contact-subject">Assunto *</label>
        <input id="contact-subject" name="subject" key={defaultSubject} defaultValue={defaultSubject} maxLength={160} required {...errorProps(errors, "subject")} />
        <FieldError errors={errors} name="subject" />
      </div>
      <div className="field full">
        <label htmlFor="contact-message">Mensagem *</label>
        <textarea id="contact-message" name="message" maxLength={3000} required {...errorProps(errors, "message")} />
        <FieldError errors={errors} name="message" />
      </div>
      <div className="honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="full">
        <button className="button primary" disabled={busy}>{busy ? "Enviando…" : "Enviar mensagem"}</button>
        <FormMessage {...feedback} />
      </div>
    </fieldset>
  </form>;
}
