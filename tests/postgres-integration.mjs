import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";

const localPackage = new URL("../outputs/integration-tools/node_modules/@electric-sql/pglite/dist/", import.meta.url);
const load = (module) => import(new URL(module, localPackage).href);
const { PGlite } = await load("index.js");
const { pgcrypto } = await load("contrib/pgcrypto.js");
const { fuzzystrmatch } = await load("contrib/fuzzystrmatch.js");
const { unaccent } = await load("contrib/unaccent.js");
const { pg_trgm } = await load("contrib/pg_trgm.js");

const migrations = new URL("../supabase/migrations/", import.meta.url);
const integration = new URL("./postgres/", import.meta.url);

test("PostgreSQL applies the Supabase migrations and verifies the local contracts", async (context) => {
  const db = new PGlite({ extensions: { pgcrypto, fuzzystrmatch, unaccent, pg_trgm } });
  context.after(() => db.close());
  await db.exec(await readFile(new URL("bootstrap.sql", integration), "utf8"));
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
    await context.test(file, async () => {
      if (file.startsWith("20261202090000")) {
        await db.exec(await readFile(new URL("legacy-fixtures.sql", integration), "utf8"));
      }
      await db.exec(await readFile(new URL(file, migrations), "utf8"));
    });
  }
  await context.test("administrator provisioning rejects email alone and accepts verified Google identity", async () => {
    const statement = await readFile(new URL("../supabase/maintenance/provision-inovart-admin.sql", import.meta.url), "utf8");
    const fixture = 'f0000000-0000-4000-8000-000000000001';
    await db.exec("select set_config('inovart.admin_email', 'admin@example.test', false)");
    await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${fixture}','admin@example.test',now())`);
    await assert.rejects(db.exec(statement), { code: "P0002" });
    await db.exec(`insert into auth.identities(user_id,provider,identity_data) values
      ('${fixture}','google','{"email":"admin@example.test","email_verified":true}')`);
    await db.exec(statement);
    const result = await db.query("select raw_app_meta_data->>'role' as role from auth.users where id = $1", [fixture]);
    assert.equal(result.rows[0].role, "admin");
  });
  const contracts = (await readdir(integration)).filter((name) => name.endsWith(".test.sql")).sort();
  for (const file of contracts) {
    await context.test(file, async () => {
      try {
        await db.exec("begin");
        await db.exec(await readFile(new URL(file, integration), "utf8"));
      } finally {
        await db.exec("rollback");
      }
    });
  }
});
