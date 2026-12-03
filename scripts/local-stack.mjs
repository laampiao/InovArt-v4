import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = fileURLToPath(new URL("../", import.meta.url));
const localUrl = "http://127.0.0.1:54321";
const appUrl = "http://127.0.0.1:5173";
const cliVersion = "3.5.0";
const optionalCli = new URL("../outputs/supabase-cli/node_modules/supabase/dist/supabase.js", import.meta.url);
const appEnv = new URL("../.env.local", import.meta.url);
const edgeEnv = new URL("../supabase/functions/.env", import.meta.url);
const excludedServices = "imgproxy,studio,postgres-meta,realtime,logflare,vector,supavisor";

async function existingText(file) {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return "";
  }
}

function run(command, args, { input = "", quiet = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, input, encoding: "utf8", windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
  if (result.error) throw new Error(`Não foi possível iniciar ${command}: ${result.error.message}`);
  if (result.status !== 0) {
    const diagnostic = quiet ? "" : (result.stderr.trim() || result.stdout.trim())
      .replace(/\bsb_(?:publishable|secret)_[\w-]+\b/g, "[chave omitida]")
      .replace(/\beyJ[\w.-]+\b/g, "[token omitido]")
      .replace(/postgres(?:ql)?:\/\/[^\s"]+/g, "[conexão omitida]")
      .slice(-1600);
    throw new Error(diagnostic || `O comando local ${command} terminou com código ${result.status}.`);
  }
  return result.stdout;
}

export function assertLocalSupabaseUrl(value) {
  const url = new URL(value);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Este comando aceita somente uma origem Supabase de loopback.");
  }
  return url.origin;
}

function cli(...args) {
  if (existsSync(optionalCli)) return run(process.execPath, [fileURLToPath(optionalCli), ...args]);
  if (!process.env.npm_execpath) throw new Error("Execute o comando por npm run.");
  return run(process.execPath, [process.env.npm_execpath, "exec", "--yes", "--package", `supabase@${cliVersion}`, "--", "supabase", ...args]);
}

function connection() {
  const status = parseEnv(cli("status", "-o", "env"));
  const apiUrl = assertLocalSupabaseUrl(status.API_URL || localUrl);
  const publishableKey = status.PUBLISHABLE_KEY || status.ANON_KEY;
  const serviceKey = status.SECRET_KEY || status.SERVICE_ROLE_KEY;
  if (!publishableKey || !serviceKey) throw new Error("A CLI local não informou as chaves para a API do Supabase.");
  return { apiUrl, publishableKey, serviceKey };
}

async function writeEnv(destination, existing, values) {
  const previous = existing.split(/\r?\n/).filter((line) => {
    const key = /^\s*(?:export\s+)?(\w+)\s*=/.exec(line)?.[1];
    return !key || !Object.hasOwn(values, key);
  }).join("\n").trimEnd();
  const generated = Object.entries(values).map(([key, value]) => `${key}=${value}`).join("\n");
  await writeFile(destination, `${previous ? `${previous}\n\n` : ""}${generated}\n`, { mode: 0o600 });
}

async function edgeHealth(apiUrl, publishableKey, token) {
  const response = await fetch(`${apiUrl}/functions/v1/inovart-api`, {
    method: "POST",
    headers: { apikey: publishableKey, "X-Inovart-Action": "health", "X-Inovart-Token": token },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.ready !== true || body.image_processor !== true) {
    throw new Error(`A Edge Function local não está pronta (HTTP ${response.status}).`);
  }
}

async function setup() {
  const saved = await existingText(appEnv);
  const appValues = parseEnv(saved);
  if (appValues.NEXT_PUBLIC_SUPABASE_URL) assertLocalSupabaseUrl(appValues.NEXT_PUBLIC_SUPABASE_URL);
  const localToken = /^[\w-]{32,}$/.test(appValues.INOVART_PROXY_TOKEN ?? "")
    ? appValues.INOVART_PROXY_TOKEN : randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(localToken).digest("hex");
  const edge = await existingText(edgeEnv);
  const maintenanceToken = parseEnv(edge).INOVART_MAINTENANCE_TOKEN || randomBytes(32).toString("base64url");
  await writeEnv(edgeEnv, edge, { INOVART_MEDIA_ORIGIN: localUrl, INOVART_MAINTENANCE_TOKEN: maintenanceToken });

  console.log("Iniciando PostgreSQL, Auth, SMTP, Storage, API e Edge Runtime do InovArt.");
  cli("start", "-x", excludedServices);
  cli("migration", "up", "--local");
  const { apiUrl, publishableKey } = connection();
  const seed = await readFile(new URL("../supabase/seed.sql", import.meta.url), "utf8");
  run("docker", ["exec", "-i", "supabase_db_inovart-local", "psql", "-X", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
    input: `${seed}\ninsert into private.integration_settings(key,value) values ('proxy_token_sha256','${hash}')
      on conflict(key) do update set value = excluded.value;\nnotify pgrst, 'reload schema';\n`,
  });

  const client = createClient(apiUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc("search_artistic_archive", { p_kind: "works", p_limit: 1 });
  if (error || !data || data.total < 100) throw new Error("A API local não retornou o catálogo de desenvolvimento após as migrações.");
  await edgeHealth(apiUrl, publishableKey, localToken);
  await writeEnv(appEnv, saved, {
    NEXT_PUBLIC_SUPABASE_URL: apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    SITE_ORIGIN: appUrl,
    INOVART_BACKEND_READY: "true",
    INOVART_PROXY_TOKEN: localToken,
  });
  console.log(`Ambiente local pronto com ${data.total} obras. Execute npm run dev e abra ${appUrl}.`);
  console.log("As mensagens de autenticação de teste estão em http://127.0.0.1:54324.");
}

async function promoteAdmin(rawEmail) {
  const email = rawEmail?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Informe o e-mail da conta local já verificada.");
  }
  const { apiUrl, serviceKey } = connection();
  const client = createClient(apiUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let user;
  for (let page = 1; !user; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error("Não foi possível consultar o serviço de autenticação local.");
    user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (data.users.length < 100) break;
  }
  if (!user?.email_confirmed_at) throw new Error("Crie a conta e confirme seu e-mail na caixa local antes de provisioná-la.");
  const { error } = await client.auth.admin.updateUserById(user.id, { app_metadata: { ...user.app_metadata, role: "admin" } });
  if (error) throw new Error("O Auth local recusou o provisionamento administrativo.");
  console.log("Papel administrativo atribuído à conta local verificada. Entre novamente para renovar a sessão.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [command, argument] = process.argv.slice(2);
    if (command === "setup") await setup();
    else if (command === "admin") await promoteAdmin(argument);
    else if (command === "stop") cli("stop");
    else throw new Error("Use npm run dev:setup, npm run dev:admin -- <email> ou npm run dev:services:stop.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
