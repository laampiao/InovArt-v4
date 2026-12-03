import { createClient } from "./supabase";
import { prepareSubmissionImage } from "./submission-image";
import { SUBMISSION_IMAGE_TYPES, SOURCE_IMAGE_MAX_BYTES } from "../supabase/functions/_shared/image-policy";

export const studioBucket = "artist-review-media";
export const availabilityLabels = { available: "Disponível", unavailable: "Indisponível", sold: "Vendida" } as const;
export type Availability = keyof typeof availabilityLabels;
export const statusLabels: Record<string, string> = {
  draft: "Rascunho", pending: "Aguardando avaliação", changes_requested: "Correções solicitadas",
  approved: "Aprovada", published: "Publicada", rejected: "Rejeitada", archived: "Arquivada", suspended: "Suspensa",
};
export const channels = [
  ["email", "E-mail", "public_email", "email"],
  ["phone", "Telefone", "public_phone", "tel"],
  ["instagram", "Instagram", "public_instagram", "text"],
  ["website_url", "Site ou portfólio", "public_website", "url"],
  ["whatsapp", "WhatsApp com DDI e DDD", "public_whatsapp", "tel"],
] as const;
export type Profile = {
  name?: string; bio?: string; city?: string | null; category_ids?: string[];
  portrait_path?: string | null; legacy_reference?: string | null;
} & Partial<Record<typeof channels[number][0], string | null> & Record<typeof channels[number][2], boolean>>;
export type Application = {
  user_id: string; artist_id: string | null; status: string; profile: Profile; pending_profile: Profile | null;
  profile_review_status: string | null; review_note: string | null; updated_at: string;
};
export type WorkValues = {
  title?: string; description?: string; category_ids?: string[]; materials?: string[]; tools?: string[];
  styles?: string[]; genres?: string[]; image_paths?: string[]; price_cents?: number | null; year?: number | null;
  availability?: Availability; shipping_details?: string | null; authorship_confirmed?: boolean; authorship_policy_version?: string;
};
export type OwnedWork = WorkValues & { id: string; slug: string; status: string; cover_url: string | null };
export type WorkRevision = {
  id: string; artist_id: string; work_id: string | null; status: string; content: WorkValues;
  review_note: string | null; updated_at: string;
};
export const applicationProjection = "user_id,artist_id,status,profile,pending_profile,profile_review_status,review_note,updated_at";
export const revisionProjection = "id,artist_id,work_id,status,content,review_note,updated_at";

export function studioError(error: unknown, fallback = "Não foi possível concluir a operação. Tente novamente.") {
  if (!(typeof error === "object" && error)) return fallback;
  const { code, message } = error as { code?: string; message?: string };
  if (code === "23505") return "Já existe uma revisão ativa. Abra o rascunho ou aguarde a avaliação.";
  if (code === "22023" || code === "42501") return message || fallback;
  if (error instanceof TypeError || /failed to fetch|network|connection|fetch failed/i.test(message ?? ""))
    return "Não foi possível conectar ao serviço. Seus campos foram preservados.";
  if (code === "PGRST202" || code === "PGRST205") return "Este ambiente ainda não tem a migração de contas e publicações.";
  if (error instanceof Error) return error.message;
  return fallback;
}

export async function studioRpc<T>(name: string, parameters?: Record<string, unknown>) {
  const { data, error } = await createClient().rpc(name, parameters ?? {});
  if (error) throw error;
  return data as T;
}

export const imageAccept = SUBMISSION_IMAGE_TYPES.join(",");
export function imageProblem(file: File) {
  if (!SUBMISSION_IMAGE_TYPES.some((type) => type === file.type)) return "Use uma imagem JPEG, PNG ou WebP.";
  if (file.size > SOURCE_IMAGE_MAX_BYTES) return "A imagem ultrapassa o limite de 25 MB por original.";
  return "";
}

export async function saveStudioImage(user: string, file: File) {
  const validated = await prepareSubmissionImage(file);
  const format = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[validated.file.type];
  if (!format) throw new Error("Use uma imagem JPEG, PNG ou WebP.");
  const path = `${user}/${crypto.randomUUID()}.${format}`;
  const { error } = await createClient().storage.from(studioBucket)
    .upload(path, validated.file, { contentType: validated.file.type, upsert: false });
  if (error) throw new Error("Não foi possível armazenar a imagem privada. Verifique a conexão e tente novamente.");
  return path;
}
