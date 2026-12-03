export function splitArtisticTerms(value: FormDataEntryValue | null) {
  return [...new Set(String(value ?? "").split(",").map((term) => term.trim()).filter(Boolean))];
}
