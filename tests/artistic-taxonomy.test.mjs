import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryLabel, categoryPath, normalizeArchiveText, sortCategories } from "../lib/artistic-taxonomy.ts";

function node(id, name, kind, parent_id = null) {
  return { id, slug: id, name, kind, parent_id, aliases: [] };
}

const arts = node("arts", "Artes visuais", "area");
const paint = node("paint", "Pintura", "category", arts.id);
const paper = node("paper", "Pintura em papel", "specialty", paint.id);
const watercolor = node("watercolor", "Aquarela", "technique", paper.id);
const legacy = node("legacy", "Madeira", "legacy");

test("shares complete hierarchy paths and follows Portuguese display order", () => {
  const catalog = [legacy, watercolor, arts, paper, paint];
  const byId = new Map(catalog.map((category) => [category.id, category]));
  assert.deepEqual(categoryPath(watercolor, byId), [arts, paint, paper, watercolor]);
  assert.equal(categoryLabel(watercolor, byId), "Artes visuais › Pintura › Pintura em papel › Aquarela");
  assert.deepEqual(sortCategories(catalog), [arts, paint, paper, watercolor, legacy]);
});

test("normalizes accent marks, whitespace and punctuation in sample searches", () => {
  assert.equal(normalizeArchiveText("  CERÂMICA / artes visuais "), "ceramica artes visuais");
  assert.equal(normalizeArchiveText("Stop–motion"), "stop motion");
  assert.equal(normalizeArchiveText("Técnica 3D"), "tecnica 3d");
});
