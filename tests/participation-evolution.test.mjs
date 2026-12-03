import test from "node:test";
import assert from "node:assert/strict";
import {
  editorialSchema, finalizableSubmissionSchema, submissionSchema,
} from "../supabase/functions/_shared/validation.ts";
import { AUTHORSHIP_POLICY_VERSION } from "../supabase/functions/_shared/authorship.ts";
import { contactLink } from "../supabase/functions/_shared/contact-channels.ts";

const drawing = "11111111-1111-4111-8111-111111111111";
const music = "22222222-2222-4222-8222-222222222222";
const work = {
  title: "Obra em colaboração", description: "Texto descritivo da obra e seu processo.",
  category_ids: [drawing], materials: ["Papel"], tools: ["Caneta"], styles: ["Expressivo"], genres: ["Retrato"],
  authorship: "human_original",
};
const proposal = {
  name: "Artista de teste", bio: "Trajetória artística com trabalhos em disciplinas diferentes.",
  email: "artista@example.test", category_ids: [drawing, music], consent: true,
  authorship_policy_version: AUTHORSHIP_POLICY_VERSION, works: [work],
};

test("validates multiple disciplines and keeps independent classification and descriptors per work", () => {
  const result = submissionSchema.parse({ ...proposal, works: [work, { ...work, category_ids: [music] }] });
  assert.deepEqual(result.category_ids, [drawing, music]);
  assert.deepEqual(result.works.map((item) => item.category_ids), [[drawing], [music]]);
  assert.deepEqual(result.works[0].tools, ["Caneta"]);
  assert.deepEqual(result.works[0].styles, ["Expressivo"]);
  assert.deepEqual(result.works[0].genres, ["Retrato"]);
  assert.equal(result.city, "");
  assert.equal(submissionSchema.safeParse({ ...proposal, category_ids: [music, music] }).success, false);
  assert.equal(submissionSchema.safeParse({ ...proposal, works: [{ ...work, category_ids: [] }] }).success, false);
});

test("rejects any AI assistance for current submissions and retains historical session evidence", () => {
  assert.equal(submissionSchema.safeParse({ ...proposal, authorship_policy_version: "inexistente" }).success, false);
  assert.equal(submissionSchema.safeParse({ ...proposal, works: [{ ...work, authorship: "ai_only" }] }).success, false);
  assert.equal(submissionSchema.safeParse({ ...proposal, works: [{ ...work, authorship: "human_assisted" }] }).success, false);
  assert.equal(finalizableSubmissionSchema.safeParse({
    ...proposal, authorship_policy_version: "2026-12-02",
    works: [{ ...work, authorship: "human_assisted", assistance_notes: "Organização de referências textuais." }],
  }).success, true);
});

test("finalizes a historically prepared upload without inferring city or authorship", () => {
  const legacy = {
    name: proposal.name, bio: proposal.bio, email: proposal.email, consent: true,
    craft_category_id: drawing, neighborhood: "Bairro anterior",
    works: [{ title: work.title, description: work.description, materials: ["Papel"] }],
  };
  assert.equal(submissionSchema.safeParse(legacy).success, false);
  const finalized = finalizableSubmissionSchema.parse(legacy);
  assert.equal(finalized.craft_category_id, drawing);
  assert.equal("neighborhood" in finalized, false);
  assert.equal("authorship" in finalized.works[0], false);
});

test("normalizes public contact links and begins with publication permission disabled", () => {
  const contacts = submissionSchema.parse({
    ...proposal, website_url: "https://example.test/portfolio", whatsapp: "+55 (11) 98765-4321",
  });
  assert.equal(contacts.whatsapp, "5511987654321");
  assert.equal(contacts.public_website, false);
  assert.equal(contacts.public_whatsapp, false);
  assert.equal(contactLink("website", contacts.website_url), "https://example.test/portfolio");
  assert.equal(contactLink("whatsapp", contacts.whatsapp), "https://wa.me/5511987654321");
  for (const website_url of ["http://example.test", "javascript:alert(1)", "https://nome:senha@example.test/"]) {
    assert.equal(submissionSchema.safeParse({ ...proposal, website_url }).success, false);
    assert.equal(contactLink("website", website_url), null);
  }
  assert.equal(contactLink("email", "teste@example.test?body=texto"), null);
  assert.equal(contactLink("email", "teste%0a@example.test"), "mailto:teste%250a@example.test");
  assert.equal(contactLink("other", "https://example.test"), null);
});

test("accepts hierarchical edits while ignoring publication fields in manual record saves", () => {
  const input = {
    table: "categories", values: {
      name: "Desenho artístico", slug: "desenho-artistico", description: "Processos artísticos de desenho.",
      kind: "specialty", parent_id: drawing, aliases: ["Ilustração manual"], status: "published",
    },
  };
  const result = editorialSchema.parse(input);
  assert.equal(result.values.parent_id, drawing);
  assert.equal(result.values.kind, "specialty");
  assert.equal("status" in result.values, false);
});
