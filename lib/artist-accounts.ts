import { z } from "zod";

export const accountEmail = z.string().trim().email("Informe um endereço de e-mail válido.").max(254);
const enteredPassword = z.string().min(1, "Informe sua senha.").max(128);
const newPassword = z.string().min(8, "Use pelo menos 8 caracteres.").max(128, "Use no máximo 128 caracteres.");

export const loginFields = z.object({ email: accountEmail, password: enteredPassword });
export const recoveryFields = z.object({ email: accountEmail });
export const signupFields = z.object({ email: accountEmail, password: newPassword, confirmation: z.string() })
  .refine((fields) => fields.password === fields.confirmation, { path: ["confirmation"], message: "Confirme a mesma senha." });
export const changePasswordFields = z.object({ password: newPassword, confirmation: z.string(), current: z.string() })
  .refine((fields) => fields.password === fields.confirmation, { path: ["confirmation"], message: "Confirme a mesma senha." });

export function emailLink(origin: string, recovery = false) {
  const url = new URL("/conta/confirmar", origin);
  if (recovery) url.searchParams.set("fluxo", "senha");
  return url.href;
}

export function authMessage(error: { code?: string; status?: number; name?: string }) {
  if (error.code === "email_not_confirmed") return "Confirme seu e-mail antes de entrar.";
  if (error.code === "invalid_credentials") return "E-mail ou senha incorretos.";
  if (error.code === "weak_password") return "Escolha uma senha mais forte.";
  if (error.code === "same_password") return "Escolha uma senha diferente da atual.";
  if (error.status === 429) return "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.";
  if (error.name === "AuthRetryableFetchError" || error.status === 0 || (error.status && error.status >= 500))
    return "Não foi possível conectar ao serviço de autenticação. Tente novamente.";
  return "O serviço de autenticação não concluiu a operação.";
}
