import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MODEL_SCENES, MODEL_VIEWER_SRC, getModelScene } from "../lib/model-scenes.ts";
const local = (path) => new URL(path, import.meta.url);

test("the carousel uses original geometry files with per-model licenses and a preserved vase", async () => {
  assert.equal(MODEL_VIEWER_SRC, "https://ajax.googleapis.com/ajax/libs/model-viewer/4.3.1/model-viewer.min.js");
  assert.ok(MODEL_SCENES.length >= 12);
  const credits = JSON.parse(await readFile(local("../public/models/arte/licenciados/creditos.json"), "utf8"));
  assert.equal(credits.length, MODEL_SCENES.length - 1);
  for (const scene of MODEL_SCENES.slice(1)) {
    const { src } = getModelScene(scene);
    const model = await readFile(local("../public" + src));
    assert.equal(model.toString("ascii", 0, 4), "glTF");
    const stored = JSON.parse(model.toString("utf8", 20, 20 + model.readUInt32LE(12)));
    assert.ok(stored.meshes.length > 0);
    assert.ok(model.length < 600000);
    const entry = credits.find(({ key }) => src.endsWith("/" + key + ".glb"));
    assert.ok(entry.author);
    assert.match(entry.source, /^https:\/\/poly\.pizza\/m\//);
    assert.match(entry.license, /^https:\/\/creativecommons\.org\//);
  }
  const { src, poster } = getModelScene("ceramicVessel");
  const original = JSON.parse(await readFile(local("../public" + src), "utf8"));
  assert.equal(original.nodes[0].name, "Vaso de cerâmica");
  const png = await readFile(local("../public" + poster));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
});

test("work-first layout and carousel support manual movement, a pause and reduced motion", async () => {
  const [model, home, hero, carousel, contact] = await Promise.all([
    "../components/model-artifact.tsx", "../app/page.tsx", "../components/hero.tsx",
    "../components/art-model-carousel.tsx", "../app/contato/page.tsx",
  ].map((path) => readFile(local(path), "utf8")));
  assert.ok(home.indexOf('kind="works"') < home.indexOf('kind="artisans"'));
  assert.match(hero, /<ArtModelCarousel \/>/);
  assert.match(carousel, /Objeto anterior/);
  assert.match(carousel, /Próximo objeto/);
  assert.match(carousel, /setTimeout/);
  assert.match(carousel, /reduced !== false/);
  assert.match(model, /"auto-rotate": !decorative && !reduceMotion && animate/);
  assert.match(model, /IntersectionObserver/);
  assert.match(contact, /<ContactForm/);
});
