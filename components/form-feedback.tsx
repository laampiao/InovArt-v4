"use client";

import { useState } from "react";
import { focusFormField, type FieldErrors } from "@/lib/form-feedback";

export function useFormFeedback() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [feedback, setFeedback] = useState<{ text: string; kind: "progress" | "error" | "success" }>();

  function showErrors(form: HTMLFormElement, found: FieldErrors) {
    setErrors(found);
    setFeedback(undefined);
    requestAnimationFrame(() => focusFormField(form, Object.keys(found)));
  }

  function clearField(name: string) {
    if (!errors[name]) return;
    setErrors((current) => {
      const remaining = { ...current };
      delete remaining[name];
      return remaining;
    });
  }

  return { errors, feedback, setFeedback, showErrors, clearField, resetErrors: () => setErrors({}) };
}

export function errorProps(errors: FieldErrors, name: string) {
  return {
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `error-${name}` : undefined,
  } as const;
}

export function FieldError({ errors, name }: { errors: FieldErrors; name: string }) {
  return errors[name] && <small className="field-error" id={`error-${name}`}>{errors[name]}</small>;
}

export function FormMessage({
  form, errors, feedback,
}: Pick<ReturnType<typeof useFormFeedback>, "errors" | "feedback"> & { form?: HTMLFormElement | null }) {
  const count = Object.keys(errors).length;
  return <>
    {count > 0 && <p role="alert" className="form-feedback form-feedback--error">
      {count === 1 ? "Confira o campo destacado." : `Confira os ${count} campos destacados.`}
      {form && <button type="button" className="text-link" onClick={() => focusFormField(form, Object.keys(errors))}>Ir ao primeiro erro</button>}
    </p>}
    {feedback?.text && <p role={feedback.kind === "error" ? "alert" : "status"} className={`form-feedback form-feedback--${feedback.kind}`}>{feedback.text}</p>}
  </>;
}
