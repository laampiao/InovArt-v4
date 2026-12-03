"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "@/components/safe-link";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";
import { accountEmail, authMessage, changePasswordFields, emailLink, loginFields, recoveryFields, signupFields } from "@/lib/artist-accounts";
import { collectFieldErrors } from "@/lib/form-feedback";
import { createClient, SUPABASE_CONFIGURATION_MESSAGE } from "@/lib/supabase";

type Mode = "login" | "signup" | "recover" | "change";

export function ArtistAccountForm({ change = false, recovery = false }: { change?: boolean; recovery?: boolean }) {
  const [mode, setMode] = useState<Mode>(change ? "change" : "login");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const feedback = useFormFeedback();
  const { errors, setFeedback, resetErrors, showErrors } = feedback;
  const changing = mode === "change";

  function select(next: Mode) {
    setMode(next);
    resetErrors();
    setFeedback(undefined);
  }

  async function operation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget;
    const raw = new FormData(form);
    const email = String(raw.get("email") ?? "");
    const password = String(raw.get("password") ?? "");
    const confirmation = String(raw.get("confirmation") ?? "");
    const current = String(raw.get("current") ?? "");
    const input = { email, password, confirmation, current };
    const schema = { login: loginFields, signup: signupFields, recover: recoveryFields, change: changePasswordFields }[mode];
    const parsed = schema.safeParse(input);
    const fields = parsed.success ? {} : collectFieldErrors(parsed.error.issues, (path) => String(path[0]));
    if (changing && !recovery && !current) fields.current = "Informe a senha atual.";
    if (Object.keys(fields).length > 0) {
      showErrors(form, fields);
      return;
    }
    resetErrors();
    lock.current = true;
    setBusy(true);
    setFeedback({ kind: "progress", text: "Processando…" });
    try {
      const auth = createClient().auth;
      if (mode === "signup") {
        const result = await auth.signUp({
          email: email.trim(), password, options: { emailRedirectTo: emailLink(location.origin) },
        });
        if (result.error) throw result.error;
        if (result.data.session) {
          location.assign("/painel-artista");
          return;
        }
        setFeedback({ kind: "success", text: "Cadastro recebido. Confira o link de confirmação no seu e-mail." });
      } else if (mode === "recover") {
        const result = await auth.resetPasswordForEmail(email.trim(), { redirectTo: emailLink(location.origin, true) });
        if (result.error) throw result.error;
        setFeedback({ kind: "success", text: "Solicitação processada. Se houver uma conta vinculada, o link chegará por e-mail." });
      } else if (mode === "login") {
        const result = await auth.signInWithPassword({ email: email.trim(), password });
        if (result.error) throw result.error;
        const role = result.data.user.app_metadata.role;
        location.assign(role === "admin" ? "/admin" : role === "editor" ? "/admin/usuarios" : "/painel-artista");
      } else {
        const user = await auth.getUser();
        if (user.error || !user.data.user?.email) throw user.error ?? { code: "session_not_found" };
        if (!recovery) {
          const result = await auth.signInWithPassword({ email: user.data.user.email, password: current });
          if (result.error?.code === "invalid_credentials") {
            showErrors(form, { current: "A senha atual está incorreta." });
            return;
          }
          if (result.error) throw result.error;
        }
        const result = await auth.updateUser({ password });
        if (result.error) throw result.error;
        form.reset();
        setFeedback({ kind: "success", text: "Senha alterada." });
      }
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error && error.message === SUPABASE_CONFIGURATION_MESSAGE ? error.message : authMessage(error as Parameters<typeof authMessage>[0]) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    if (lock.current || !formRef.current) return;
    const email = accountEmail.safeParse(new FormData(formRef.current).get("email"));
    if (!email.success) {
      showErrors(formRef.current, { email: "Informe um endereço de e-mail válido." });
      return;
    }
    lock.current = true;
    setBusy(true);
    setFeedback({ kind: "progress", text: "Solicitando novo link…" });
    try {
      const result = await createClient().auth.resend({ type: "signup", email: email.data, options: { emailRedirectTo: emailLink(location.origin) } });
      if (result.error) throw result.error;
      setFeedback({ kind: "success", text: "Solicitação de confirmação processada. Confira sua caixa de entrada." });
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error && error.message === SUPABASE_CONFIGURATION_MESSAGE ? error.message : authMessage(error as Parameters<typeof authMessage>[0]) });
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  const title = { login: "Entrar", signup: "Criar conta", recover: "Recuperar senha", change: "Alterar senha" }[mode];
  return <section className="window form-padding account-panel" aria-label={title}>
    {!changing && <div className="actions account-modes">
      <button type="button" className="button" aria-pressed={mode === "login"} disabled={busy} onClick={() => select("login")}>Entrar</button>
      <button type="button" className="button" aria-pressed={mode === "signup"} disabled={busy} onClick={() => select("signup")}>Criar conta</button>
      <button type="button" className="button" aria-pressed={mode === "recover"} disabled={busy} onClick={() => select("recover")}>Recuperar senha</button>
    </div>}
    <form ref={formRef} onSubmit={operation} noValidate onInput={(event) => feedback.clearField((event.target as HTMLInputElement).name)}>
      <fieldset className="form-grid form-reset" disabled={busy}>
        <legend>{title}</legend>
        {!changing && <div className="field full">
          <label htmlFor="account-email">E-mail</label>
          <input id="account-email" name="email" type="email" autoComplete="email" required {...errorProps(errors, "email")} />
          <FieldError errors={errors} name="email" />
        </div>}
        {changing && !recovery && <div className="field full">
          <label htmlFor="account-current">Senha atual</label>
          <input id="account-current" name="current" type="password" autoComplete="current-password" required {...errorProps(errors, "current")} />
          <FieldError errors={errors} name="current" />
        </div>}
        {mode !== "recover" && <div className="field full">
          <label htmlFor="account-password">{changing ? "Nova senha" : "Senha"}</label>
          <input id="account-password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required {...errorProps(errors, "password")} />
          {mode !== "login" && <small>Use ao menos oito caracteres.</small>}
          <FieldError errors={errors} name="password" />
        </div>}
        {(mode === "signup" || changing) && <div className="field full">
          <label htmlFor="account-confirmation">Confirme a senha</label>
          <input id="account-confirmation" name="confirmation" type="password" autoComplete="new-password" required {...errorProps(errors, "confirmation")} />
          <FieldError errors={errors} name="confirmation" />
        </div>}
        <div className="full actions">
          <button type="submit" className="button primary" disabled={busy}>{busy ? "Aguarde…" : title}</button>
          {mode === "signup" && <button type="button" className="button" disabled={busy} onClick={() => void resend()}>Reenviar confirmação</button>}
          {changing && <Link className="button" href="/painel-artista">Voltar ao painel</Link>}
        </div>
      </fieldset>
      <FormMessage {...feedback} />
    </form>
  </section>;
}
