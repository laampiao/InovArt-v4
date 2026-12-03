import test from "node:test";
import assert from "node:assert/strict";
import { signupFields, loginFields, recoveryFields, changePasswordFields, emailLink, authMessage } from "../lib/artist-accounts.ts";
import { collectFieldErrors } from "../lib/form-feedback.ts";

test("signup reports email, short password and mismatched confirmation together", () => {
  const result = signupFields.safeParse({ email: "inválido", password: "xyz", confirmation: "outra" });
  assert.equal(result.success, false);
  const errors = collectFieldErrors(result.error.issues, (path) => String(path[0]));
  assert.deepEqual(Object.keys(errors), ["email", "password", "confirmation"]);
  assert.match(errors.email, /e-mail/);
  assert.match(errors.password, /8 caracteres/);
  assert.match(errors.confirmation, /mesma senha/);
});

test("account recovery and password change use fixed app callbacks and specific validation", () => {
  assert.equal(emailLink("https://inovart.example"), "https://inovart.example/conta/confirmar");
  assert.equal(emailLink("https://inovart.example", true), "https://inovart.example/conta/confirmar?fluxo=senha");
  assert.equal(loginFields.safeParse({ email: "pessoa@example.test", password: "" }).success, false);
  assert.equal(recoveryFields.safeParse({ email: "pessoa@example.test" }).success, true);
  assert.equal(changePasswordFields.safeParse({ password: "segredo-ok", confirmation: "segredo-ok", current: "" }).success, true);
  assert.match(authMessage({ code: "email_not_confirmed" }), /Confirme/);
  assert.match(authMessage({ status: 503 }), /conectar/);
});
