import { createBrowserClient } from "@supabase/ssr";

const nonEmpty = (...values: Array<string | undefined>) => values.find((value) => value?.trim())?.trim();
export const SUPABASE_URL = nonEmpty(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? "";
export const SUPABASE_KEY = nonEmpty(
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
) ?? "";

export const SUPABASE_CONFIGURATION_MESSAGE = "O Supabase desta versão ainda não foi configurado.";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

function makeBrowserClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
}

let browserClient: ReturnType<typeof makeBrowserClient> | undefined;

export function createClient() {
  if (!supabaseConfigured) throw new Error(SUPABASE_CONFIGURATION_MESSAGE);
  browserClient ??= makeBrowserClient();
  return browserClient;
}
