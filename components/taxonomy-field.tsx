"use client";

import { categoryLabel, categoryPath, sortCategories, type Category } from "@/lib/artistic-taxonomy";

export const taxonomyLevels = {
  area: "Área", category: "Categoria", specialty: "Especialidade", technique: "Técnica", legacy: "Classificação anterior",
} as const;

export function TaxonomyField({
  categories, name, label, selected = [], invalid = false, includeLegacy = false,
}: {
  categories: readonly Category[];
  name: string;
  label: string;
  selected?: string[];
  invalid?: boolean;
  includeLegacy?: boolean;
}) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const groups = new Map<string, { label: string; entries: Category[] }>();
  for (const category of sortCategories(categories)) {
    if (category.kind === "legacy" && !includeLegacy) continue;
    const root = categoryPath(category, byId)[0] ?? category;
    const key = root.kind === "legacy" ? "legacy" : root.id;
    const group = groups.get(key) ?? { label: root.kind === "legacy" ? "Classificações anteriores" : root.name, entries: [] };
    group.entries.push(category);
    groups.set(key, group);
  }

  return (
    <fieldset className="full work-fieldset taxonomy-field" id={name} data-error-field={name} tabIndex={-1} aria-invalid={invalid || undefined} aria-describedby={invalid ? `error-${name}` : undefined}>
      <legend className="mono">{label}</legend>
      <p className="muted">Abra uma área e marque os termos correspondentes. Você pode selecionar em mais de uma área.</p>
      {[...groups].map(([key, group]) => (
        <details key={key} open={group.entries.some((entry) => selected.includes(entry.id)) || undefined}>
          <summary>{group.label}</summary>
          {group.entries.map((entry) => (
            <label className="check-row" key={entry.id}>
              <input type="checkbox" name={name} value={entry.id} defaultChecked={selected.includes(entry.id)} />
              <span>{taxonomyLevels[entry.kind]} · {categoryLabel(entry, byId)}</span>
            </label>
          ))}
        </details>
      ))}
    </fieldset>
  );
}
