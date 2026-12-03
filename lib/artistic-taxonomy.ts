export const categoryKinds = ["area", "category", "specialty", "technique", "legacy"] as const;

export type CategoryKind = typeof categoryKinds[number];

export type Category = {
  id: string;
  slug: string;
  name: string;
  kind: CategoryKind;
  parent_id: string | null;
  aliases: string[];
};

const collator = new Intl.Collator("pt-BR", { sensitivity: "base" });

export function categoryPath(category: Category, categories: ReadonlyMap<string, Category>): Category[] {
  const path: Category[] = [];
  const visited = new Set<string>();
  let current: Category | undefined = category;

  while (current && !visited.has(current.id)) {
    path.unshift(current);
    visited.add(current.id);
    current = current.parent_id ? categories.get(current.parent_id) : undefined;
  }

  return path;
}

export function categoryLabel(category: Category, categories: ReadonlyMap<string, Category>): string {
  return categoryPath(category, categories).map(({ name }) => name).join(" › ");
}

export function sortCategories(categories: readonly Category[]): Category[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return categories.map((category) => ({ category, label: categoryLabel(category, byId) }))
    .sort((first, second) =>
      Number(first.category.kind === "legacy") - Number(second.category.kind === "legacy") ||
      collator.compare(first.label, second.label)
    )
    .map(({ category }) => category);
}

export function normalizeArchiveText(value: string): string {
  return value.normalize("NFD").replace(/\p{Mark}/gu, "").toLocaleLowerCase("pt-BR")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}
