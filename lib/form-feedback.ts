export type FieldErrors = Record<string, string>;
type Issue = { path: (string | number)[]; message: string; code: string };

export function collectFieldErrors(issues: readonly Issue[], fieldName: (path: Issue["path"]) => string) {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const name = fieldName(issue.path);
    if (errors[name]) continue;
    errors[name] = issue.code === "custom" || issue.message.startsWith("Informe") || issue.message.startsWith("Use")
      ? issue.message
      : "Confira o preenchimento deste campo.";
  }
  return errors;
}

function fieldTarget(form: HTMLFormElement, name: string) {
  const group = [...form.querySelectorAll<HTMLElement>("[data-error-field]")].find((field) => field.dataset.errorField === name);
  if (group) return group;
  const field = form.elements.namedItem(name);
  return field instanceof HTMLElement ? field : null;
}

export function focusFormField(form: HTMLFormElement, fields: readonly string[]) {
  const candidates = fields.map((name) => fieldTarget(form, name)).filter((node): node is HTMLElement => Boolean(node));
  candidates.sort((first, second) => first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1);
  const target = candidates[0];
  if (!target) return;
  let section = target.closest("details");
  while (section) {
    section.open = true;
    section = section.parentElement?.closest("details") ?? null;
  }
  target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  target.focus({ preventScroll: true });
}
