import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./artistic-taxonomy";
import { SUPABASE_CONFIGURATION_MESSAGE, SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "./supabase";

export const CATEGORY_SELECTION = "id,slug,name,kind,parent_id,aliases";

const ARTIST_SELECTION = `id,slug,name,craft,bio,city,quote,portrait_url,artisan_categories(categories(${CATEGORY_SELECTION}))`;
const WORK_SELECTION = `id,slug,title,description,materials,tools,styles,genres,cover_url,year,price_cents,shipping_details,availability,artisans(name,slug),work_categories(categories(${CATEGORY_SELECTION}))`;

export type Artisan = {
  id: string;
  slug: string;
  name: string;
  craft: string;
  bio: string;
  city: string | null;
  quote: string | null;
  portrait_url: string | null;
  artisan_categories: { categories: Category | null }[];
};

export type Work = {
  id: string;
  slug: string;
  title: string;
  description: string;
  materials: string[];
  tools: string[];
  styles: string[];
  genres: string[];
  cover_url: string | null;
  year: number | null;
  price_cents: number | null;
  shipping_details: string | null;
  availability?: "available" | "unavailable" | "sold";
  artisans: { name: string; slug: string } | null;
  work_categories: { categories: Category | null }[];
};

export type ArchiveKind = "artisans" | "works";
export type ArchiveItem = {
  slug: string;
  title: string;
  subtitle: string | null;
  byline: string | null;
  image: string | null;
  imageTitle: string;
  portrait: string | null;
};

export type ArchiveResult = { emptyCatalog: boolean; total: number; items: ArchiveItem[] };
export const ARCHIVE_PAGE_SIZE = 24;

function makeArchiveClient() {
  if (!supabaseConfigured) throw new Error(SUPABASE_CONFIGURATION_MESSAGE);
  return createSupabaseClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "inovart-public-anon",
    },
  });
}

let archiveClient: ReturnType<typeof makeArchiveClient> | undefined;

export function publicClient() {
  archiveClient ??= makeArchiveClient();
  return archiveClient;
}

export async function loadArtisan(slug: string) {
  const { data, error } = await publicClient().from("artisans").select(ARTIST_SELECTION)
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) throw new Error("O arquivo está temporariamente indisponível.");
  return data as unknown as Artisan | null;
}

export async function loadWork(slug: string) {
  const { data, error } = await publicClient().from("works").select(WORK_SELECTION)
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) throw new Error("O arquivo está temporariamente indisponível.");
  return data as unknown as Work | null;
}

export async function searchArchive({
  kind, query, category, page, limit, signal,
}: {
  kind: ArchiveKind;
  query: string;
  category: string;
  page: number;
  limit: number;
  signal: AbortSignal;
}): Promise<ArchiveResult> {
  const { data, error } = await publicClient().rpc("search_artistic_archive", {
    p_kind: kind,
    p_query: query,
    p_category: category,
    p_limit: limit,
    p_offset: page * limit,
  }).abortSignal(signal);
  if (error) throw new Error(archiveFailure(error));
  return data as ArchiveResult;
}

export function archiveFailure(error: { code?: string; message?: string }) {
  if (["PGRST202", "PGRST205", "42703", "42P01"].includes(error.code ?? ""))
    return "O banco deste ambiente ainda não tem as migrações do acervo.";
  if (/fetch|network|connection|conexão|timeout/i.test(error.message ?? ""))
    return "Não foi possível conectar ao acervo. Confira a conexão e tente novamente.";
  return "O serviço do acervo retornou um erro. Tente novamente.";
}

export function safeMediaUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === SUPABASE_URL && url.pathname.startsWith("/storage/v1/object/public/public-media/")
      ? url.href
      : null;
  } catch {
    return null;
  }
}
