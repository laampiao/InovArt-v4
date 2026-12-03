import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const proxyToken = "test-proxy-token-with-more-than-32-characters";
const maintenanceToken = "test-maintenance-token-covers-32-characters";
const authorCategory = "827555af-4833-451a-a8b1-3f33021fc101";
const workCategory = "c10e0b98-ab28-489b-bed3-78c185ddc102";
const profileId = "f9d22b19-86bd-493b-a52f-d5be21b8a900";
const originalFetch = globalThis.fetch;
const originalServe = Deno.serve;
const storedSubmissions = new Map();
const sessions = new Map();
const inbox = [];
const calls = [];
let handler;

Deno.test("Edge request handling validates authorization and persists the new submission contract", async (test) => {
  Deno.env.set("SUPABASE_URL", "http://supabase.example.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
  Deno.env.set("INOVART_MAINTENANCE_TOKEN", maintenanceToken);
  Deno.serve = (serveHandler) => { handler = serveHandler; };
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    calls.push({ path: url.pathname, method: request.method });
    assert.equal(url.hostname, "supabase.example.test");
    const body = async () => await request.json();
    const id = url.searchParams.get("id")?.replace(/^eq\./, "");
    const clientResponse = (rows) => Response.json(
      request.headers.get("accept") === "application/vnd.pgrst.object+json" ? rows[0] : rows,
    );
    switch (url.pathname) {
      case "/rest/v1/rpc/read_integration_setting":
        return Response.json(createHash("sha256").update(proxyToken).digest("hex"));
      case "/rest/v1/rpc/list_unreferenced_artist_uploads":
      case "/rest/v1/rpc/claim_expired_submission_uploads":
        return Response.json([]);
      case "/rest/v1/rpc/consume_request_limit":
        return Response.json(true);
      case "/rest/v1/rpc/save_submission": {
        const proposal = await body();
        storedSubmissions.set(proposal.p_id, proposal);
        return Response.json(proposal.p_id);
      }
      case "/rest/v1/categories": {
        const ids = url.searchParams.get("id") ?? "";
        return Response.json([authorCategory, workCategory].filter((category) => ids.includes(category))
          .map((category) => ({ id: category })));
      }
      case "/rest/v1/artisan_submissions":
        return clientResponse(storedSubmissions.has(id) ? [{ id }] : []);
      case "/rest/v1/submission_upload_sessions": {
        if (request.method === "GET") return clientResponse(sessions.has(id) ? [sessions.get(id)] : []);
        if (request.method === "POST") {
          const session = await body();
          sessions.set(session.id, { ...session, updated_at: new Date().toISOString(), state: "prepared" });
          return new Response(null, { status: 201 });
        }
        if (request.method === "PATCH") {
          Object.assign(sessions.get(id), await body());
          return clientResponse([sessions.get(id)]);
        }
        sessions.delete(id);
        return new Response(null, { status: 204 });
      }
      case "/rest/v1/contact_messages":
        inbox.push(await body());
        return new Response(null, { status: 201 });
      case "/auth/v1/user":
        return Response.json({
          id: profileId, email_confirmed_at: "2026-12-02T18:00:00Z",
          app_metadata: request.headers.get("authorization") === "Bearer editor-fixture" ? { role: "admin" } : {},
          user_metadata: { role: "admin" },
        });
      default:
        throw new Error(`Unexpected mock path ${url.pathname}`);
    }
  };

  try {
    await import("../supabase/functions/inovart-api/index.ts");

    function request(action, body, options = {}) {
      const headers = new Headers({
        "x-inovart-action": action,
        "x-inovart-token": options.token ?? proxyToken,
        "x-inovart-client-hash": "a".repeat(64),
      });
      if (options.auth) headers.set("authorization", `Bearer ${options.auth}`);
      if (!(body instanceof FormData)) headers.set("content-type", "application/json");
      return handler(new Request("http://edge.example.test", {
        method: "POST", headers,
        body: body instanceof FormData ? body : JSON.stringify(body),
      }));
    }

    await test.step("confirms contact only after private storage and rejects honeypot input", async () => {
      const message = { name: "Pessoa teste", email: "fixture@example.test", subject: "Correção no acervo", message: "Mensagem para a caixa privada." };
      assert.equal((await request("contact", { ...message, website: "spam" })).status, 400);
      assert.equal(inbox.length, 0);
      const accepted = await request("contact", message);
      assert.equal(accepted.status, 201);
      assert.deepEqual(await accepted.json(), { received: true });
      assert.equal(inbox[0].email, message.email);
    });

    const proposal = {
      name: "Artista nos testes", bio: "Trajetória de teste em múltiplas linguagens artísticas.",
      email: "user@example.test", city: "Curitiba", consent: true,
      category_ids: [authorCategory, workCategory], authorship_policy_version: "2026-12-03",
      works: [{
        title: "Obra de teste", description: "Descrição da obra e de seu processo.",
        materials: ["Papel"], tools: ["Caneta"], category_ids: [workCategory], authorship: "human_original",
      }],
    };

    await test.step("rejects a missing proxy credential and protects scheduled maintenance separately", async () => {
      const before = calls.length;
      assert.equal((await request("submission", {}, { token: "" })).status, 401);
      assert.equal((await request("cleanup_expired_uploads", {}, { token: proxyToken })).status, 401);
      assert.equal(calls.length, before);
      assert.equal((await request("cleanup_expired_uploads", {}, { token: maintenanceToken })).status, 200);
      assert.equal(calls.at(-1).path, "/rest/v1/rpc/list_unreferenced_artist_uploads");
    });

    await test.step("denies editorial access based on app metadata rather than editable user metadata", async () => {
      const response = await request("editorial", { action: "review", status: "approved" }, { auth: "ordinary-user" });
      assert.equal(response.status, 403);
      const noConfirmation = await request("editorial", {
        action: "review", status: "approved", id: crypto.randomUUID(),
      }, { auth: "editor-fixture" });
      assert.equal(noConfirmation.status, 400);
      assert.match((await noConfirmation.json()).error, /autoria/);
    });

    await test.step("prepares, authorizes finalization and saves a classified and versioned proposal", async () => {
      const id = crypto.randomUUID();
      const response = await request("submission", { phase: "prepare", request_id: id, data: proposal, files: [] });
      assert.equal(response.status, 200);
      const prepared = await response.json();
      assert.ok(prepared.session_token);
      const finalize = { phase: "finalize", request_id: id, session_token: prepared.session_token };
      assert.equal((await request("submission", { ...finalize, session_token: "x".repeat(40) })).status, 401);
      assert.equal((await request("submission", finalize)).status, 201);
      const saved = storedSubmissions.get(id);
      assert.deepEqual(saved.p_data.category_ids, [authorCategory, workCategory]);
      assert.equal(saved.p_data.city, "Curitiba");
      assert.equal(saved.p_data.public_whatsapp, false);
      assert.equal(saved.p_works[0].authorship, "human_original");
      assert.deepEqual(saved.p_works[0].tools, ["Caneta"]);
      assert.deepEqual(sessions.get(id).data, {});
      assert.equal((await request("submission", finalize)).status, 200);
    });

    await test.step("validates the direct multipart contract and rejects unknown taxonomy IDs", async () => {
      const id = crypto.randomUUID();
      const form = new FormData();
      form.set("data", JSON.stringify(proposal));
      form.set("request_id", id);
      assert.equal((await request("submission", form)).status, 201);
      assert.equal(storedSubmissions.get(id).p_data.authorship_policy_version, "2026-12-03");
      const unknown = { ...proposal, category_ids: [crypto.randomUUID()] };
      const response = await request("submission", {
        phase: "prepare", request_id: crypto.randomUUID(), data: unknown, files: [],
      });
      assert.equal(response.status, 400);
    });
  } finally {
    Deno.serve = originalServe;
    globalThis.fetch = originalFetch;
  }
});
