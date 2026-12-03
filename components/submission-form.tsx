"use client";

import Link from "./safe-link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { submissionSchema } from "@/lib/validation";
import { CATEGORY_SELECTION } from "@/lib/archive";
import type { Category } from "@/lib/artistic-taxonomy";
import { splitArtisticTerms } from "@/lib/artistic-terms";
import { TaxonomyField } from "@/components/taxonomy-field";
import { AUTHORSHIP_POLICY_VERSION, authorshipStatement } from "@/supabase/functions/_shared/authorship";
import { apiRequest } from "@/lib/api-client";
import { createClient } from "@/lib/supabase";
import { parseBrlToCents } from "@/lib/currency";
import {
  SOURCE_IMAGE_MAX_BYTES,
  SUBMISSION_IMAGE_MAX_PIXELS,
  SUBMISSION_IMAGE_TYPES,
} from "@/supabase/functions/_shared/image-policy";

const accepted = [...SUBMISSION_IMAGE_TYPES];
const maxMegapixels = SUBMISSION_IMAGE_MAX_PIXELS / 1_000_000;
const maxSourceMegabytes = SOURCE_IMAGE_MAX_BYTES / (1024 * 1024);


type SubmissionUpload = { field: string; path: string; token: string };
type PrepareSubmissionResponse = Record<string, unknown> & {
  received: boolean;
  id: string;
  session_token?: string;
  uploads?: SubmissionUpload[];
};

export function SubmissionForm() {
  const requestId = useRef<string | null>(null);
  const sessionToken = useRef<string | null>(null);
  const optimizedFiles = useRef(new Map<string, {
    fingerprint: string;
    file: File;
    optimized: boolean;
  }>());
  const [workCount, setWorkCount] = useState(1);
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState(false);
  const [invalidField, setInvalidField] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [classificationStatus, setClassificationStatus] = useState("Carregando a classificação artística…");

  useEffect(() => {
    let active = true;
    createClient()
      .from("categories")
      .select(CATEGORY_SELECTION)
      .neq("kind", "legacy")
      .then(({ data, error }) => {
        if (!active) return;
        const options = (data || []) as Category[];
        setCategories(options);
        setClassificationStatus(error || !options.length
          ? "A classificação está indisponível. Recarregue a página para tentar novamente."
          : "");
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const raw = new FormData(form);
    const works = Array.from({ length: workCount }, (_, index) => ({
      title: String(raw.get(`work_title_${index}`) || ""),
      description: String(raw.get(`work_description_${index}`) || ""),
      materials: splitArtisticTerms(raw.get(`work_materials_${index}`)),
      tools: splitArtisticTerms(raw.get(`work_tools_${index}`)),
      styles: splitArtisticTerms(raw.get(`work_styles_${index}`)),
      genres: splitArtisticTerms(raw.get(`work_genres_${index}`)),
      category_ids: raw.getAll(`work_categories_${index}`),
      authorship: raw.get(`work_authorship_${index}`),

      price_cents: parseBrlToCents(raw.get(`work_price_${index}`)),
      shipping_details: String(raw.get(`work_shipping_${index}`) || ""),
    }));
    const parsed = submissionSchema.safeParse({
      name: raw.get("name"),
      email: raw.get("email"),
      phone: raw.get("phone"),
      instagram: raw.get("instagram"),
      website_url: raw.get("website_url"),
      whatsapp: raw.get("whatsapp"),
      bio: raw.get("bio"),
      city: raw.get("city"),
      category_ids: raw.getAll("category_ids"),
      authorship_policy_version: AUTHORSHIP_POLICY_VERSION,
      works,
      consent: raw.get("consent") === "on",
      public_email: raw.get("public_email") === "on",
      public_phone: raw.get("public_phone") === "on",
      public_instagram: raw.get("public_instagram") === "on",
      public_website: raw.get("public_website") === "on",
      public_whatsapp: raw.get("public_whatsapp") === "on",
    });

    if (!parsed.success) {
      const path = parsed.error.issues[0]?.path || [];
      const workFieldNames: Record<string, string> = {
        title: "title",
        description: "description",
        materials: "materials",
        tools: "tools",
        styles: "styles",
        genres: "genres",
        category_ids: "categories",
        authorship: "authorship",

        price_cents: "price",
        shipping_details: "shipping",
      };
      const key = String(path[2] || "title");
      const field =
        path[0] === "works"
          ? `work_${workFieldNames[key] || "title"}_${Number(path[1] || 0)}`
          : String(path[0] || "bio");
      setInvalidField(field);
      const issue = parsed.error.issues[0];
      setState(issue?.code === "custom" ? issue.message :
        "Confira os campos obrigatórios, o preço informado e os limites de texto antes de continuar.");
      requestAnimationFrame(() => {
        const target = document.getElementById(field) || form.elements.namedItem(field);
        if (target instanceof HTMLElement) target.focus();
      });
      return;
    }

    for (const [field, value] of raw.entries()) {
      if (!(value instanceof File) || !value.size) continue;
      if (!accepted.includes(value.type as (typeof accepted)[number]) || value.size > SOURCE_IMAGE_MAX_BYTES) {
        setInvalidField(field);
        setState(`A imagem "${value.name}" precisa ser JPEG, PNG ou WebP e ter até ${maxSourceMegabytes} MB.`);
        requestAnimationFrame(() =>
          (form.elements.namedItem(field) as HTMLElement | null)?.focus(),
        );
        return;
      }
    }

    const files: { field: string; inputName: string; file: File }[] = [];
    const portrait = raw.get("portrait");
    if (portrait instanceof File && portrait.size)
      files.push({ field: "portrait", inputName: "portrait", file: portrait });
    for (let index = 0; index < workCount; index++) {
      for (let photo = 0; photo < 2; photo++) {
        const field = `work_${index}_${photo}`;
        const file = raw.get(`work_image_${index}_${photo}`);
        if (file instanceof File && file.size)
          files.push({ field, inputName: `work_image_${index}_${photo}`, file });
      }
    }

    requestId.current ??= crypto.randomUUID();

    setBusy(true);
    try {
      const preparedFiles: typeof files = [];
      let optimizedCount = 0;
      if (files.length) {
        const { prepareSubmissionImage, submissionImageFingerprint } = await import("@/lib/submission-image");
        for (let index = 0; index < files.length; index++) {
          const item = files[index];
          const fingerprint = submissionImageFingerprint(item.file);
          const cached = optimizedFiles.current.get(item.field);
          setState(`Otimizando imagem ${index + 1} de ${files.length}…`);
          try {
            const result = cached?.fingerprint === fingerprint
              ? { file: cached.file, optimized: cached.optimized }
              : await prepareSubmissionImage(item.file);
            optimizedFiles.current.set(item.field, {
              fingerprint,
              file: result.file,
              optimized: result.optimized,
            });
            if (result.optimized) optimizedCount++;
            preparedFiles.push({ ...item, file: result.file });
          } catch (error) {
            setInvalidField(item.inputName);
            requestAnimationFrame(() =>
              (form.elements.namedItem(item.inputName) as HTMLElement | null)?.focus(),
            );
            throw error;
          }
        }
      }
      setState(optimizedCount
        ? `${optimizedCount} imagem(ns) otimizada(s). Preparando o envio seguro…`
        : "Preparando o envio seguro das imagens…");
      const prepared = await apiRequest<PrepareSubmissionResponse>("/api/submissions", {
        phase: "prepare",
        request_id: requestId.current,
        session_token: sessionToken.current || undefined,
        data: parsed.data,
        website: String(raw.get("website") || ""),
        files: preparedFiles.map(({ field, file }) => ({ field, type: file.type, size: file.size })),
      });
      if (!prepared.received) {
        if (!prepared.session_token || !Array.isArray(prepared.uploads))
          throw new Error("Não foi possível preparar o envio das imagens.");
        sessionToken.current = prepared.session_token;
        const filesByField = new Map(preparedFiles.map((item) => [item.field, item.file]));
        if (prepared.uploads.length !== preparedFiles.length)
          throw new Error("A preparação das imagens ficou incompleta. Tente novamente.");
        const storage = createClient().storage.from("submission-media");
        let nextUpload = 0;
        let uploaded = 0;
        const uploadWorker = async () => {
          while (nextUpload < prepared.uploads!.length) {
            const upload = prepared.uploads![nextUpload++];
            const file = filesByField.get(upload.field);
            if (!file) throw new Error("A preparação das imagens ficou inconsistente. Tente novamente.");
            const result = await storage.uploadToSignedUrl(upload.path, upload.token, file, {
              contentType: file.type,
            });
            if (result.error)
              throw new Error(`Não foi possível enviar a imagem "${file.name}". Tente novamente.`);
            uploaded++;
            setState(`Enviando imagem ${uploaded} de ${preparedFiles.length}…`);
          }
        };
        await Promise.all(Array.from(
          { length: Math.min(2, prepared.uploads.length) },
          () => uploadWorker(),
        ));
        setState("Validando as imagens e salvando sua proposta…");
        await apiRequest("/api/submissions", {
          phase: "finalize",
          request_id: requestId.current,
          session_token: sessionToken.current,
        });
      }
      form.reset();

      setWorkCount(1);
      requestId.current = null;
      sessionToken.current = null;
      optimizedFiles.current.clear();
      setReceived(true);
      setState("Recebemos seu material. A equipe vai revisar sua proposta antes da publicação.");
    } catch (error) {
      setState(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar. Seus campos foram preservados.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (received) {
    return (
      <div className="window form-padding">
        <p className="eyebrow">Envio recebido</p>
        <h2>Obrigado por compartilhar seu fazer.</h2>
        <p>{state}</p>
        <Link className="button" href="/artesaos">
          Explorar o arquivo →
        </Link>
      </div>
    );
  }

  return (
    <form
      className="window submission-form"
      onSubmit={submit}
      onInput={(event) => {
        if ((event.target as HTMLInputElement).name === invalidField) setInvalidField("");
      }}
    >
      <div className="window-bar">
        formulario_participacao.v2 <span>* obrigatório</span>
      </div>
      <fieldset disabled={busy} className="form-grid form-padding form-reset">
        <div className="field">
          <label htmlFor="name">Nome *</label>
          <input
            id="name"
            name="name"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            aria-invalid={invalidField === "name" || undefined}
            aria-describedby={invalidField === "name" ? "submission-status" : undefined}
          />
        </div>
        <div className="field">
          <label htmlFor="city">Cidade (opcional)</label>
          <input id="city" name="city" maxLength={120} autoComplete="address-level2" />
          <small>Se você preencher, a cidade poderá aparecer no perfil publicado.</small>
        </div>
        {categories.length > 0
          ? <TaxonomyField categories={categories} name="category_ids" label="Áreas e especialidades de atuação *" invalid={invalidField === "category_ids"} />
          : <p className="full" role="status">{classificationStatus}</p>}
        <div className="field">
          <label htmlFor="email">E-mail *</label>
          <input
            id="email"
            name="email"
            type="email"
            maxLength={254}
            required
            autoComplete="email"
            aria-invalid={invalidField === "email" || undefined}
            aria-describedby={invalidField === "email" ? "submission-status" : undefined}
          />
        </div>
        <div className="field">
          <label htmlFor="phone">Telefone</label>
          <input id="phone" name="phone" type="tel" maxLength={32} autoComplete="tel" />
        </div>
        <div className="field">
          <label htmlFor="instagram">Instagram</label>
          <input id="instagram" name="instagram" placeholder="@usuario" maxLength={100} />
        </div>
        <div className="field">
          <label htmlFor="website_url">Site ou portfólio</label>
          <input id="website_url" name="website_url" type="url" autoComplete="url" maxLength={500} placeholder="https://" aria-invalid={invalidField === "website_url" || undefined} />
        </div>
        <div className="field">
          <label htmlFor="whatsapp">WhatsApp</label>
          <input id="whatsapp" name="whatsapp" type="tel" maxLength={32} placeholder="+55 35 99999-0000" aria-invalid={invalidField === "whatsapp" || undefined} />
          <small>Inclua o código do país e o DDD.</small>
        </div>
        <div className="field full">
          <label htmlFor="bio">Sua história e seu processo *</label>
          <textarea
            id="bio"
            name="bio"
            required
            minLength={40}
            maxLength={3000}
            placeholder="Como você começou? Quais materiais, gestos e saberes fazem parte do seu trabalho?"
            aria-invalid={invalidField === "bio" || undefined}
            aria-describedby={invalidField === "bio" ? "submission-status" : undefined}
          />
        </div>
        <div className="field full">
          <label htmlFor="portrait">Retrato autorizado · original de até {maxSourceMegabytes} MB</label>
          <input id="portrait" name="portrait" type="file" accept={accepted.join(",")} />
          <small>JPEG, PNG ou WebP. Acima de {maxMegapixels} MP, a imagem será otimizada antes do envio.</small>
        </div>

        {Array.from({ length: workCount }, (_, index) => (
          <fieldset className="full work-fieldset" key={index}>
            <legend className="mono">Trabalho {index + 1}</legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={`work_title_${index}`}>Título *</label>
                <input
                  id={`work_title_${index}`}
                  name={`work_title_${index}`}
                  required
                  minLength={2}
                  maxLength={160}
                  aria-invalid={invalidField === `work_title_${index}` || undefined}
                />
              </div>
              <div className="field">
                <label htmlFor={`work_materials_${index}`}>Materiais, separados por vírgula</label>
                <input
                  id={`work_materials_${index}`}
                  name={`work_materials_${index}`}
                  maxLength={1200}
                />
              </div>
              {[
                ["tools", "Ferramentas"],
                ["styles", "Estilos"],
                ["genres", "Gêneros"],
              ].map(([field, label]) => (
                <div className="field" key={field}>
                  <label htmlFor={`work_${field}_${index}`}>{label}, separados por vírgula</label>
                  <input id={`work_${field}_${index}`} name={`work_${field}_${index}`} maxLength={1200} />
                </div>
              ))}
              {categories.length > 0 && <TaxonomyField categories={categories} name={`work_categories_${index}`} label="Classificação da obra *" invalid={invalidField === `work_categories_${index}`} />}
              <label className="check-row full">
                <input id={`work_authorship_${index}`} name={`work_authorship_${index}`} value="human_original" type="checkbox" required />
                {authorshipStatement}
              </label>
              <div className="field">
                <label htmlFor={`work_price_${index}`}>Preço em R$</label>
                <input
                  id={`work_price_${index}`}
                  name={`work_price_${index}`}
                  inputMode="decimal"
                  placeholder="Ex.: 120,00"
                  maxLength={15}
                  aria-invalid={invalidField === `work_price_${index}` || undefined}
                />
                <small>Deixe vazio para exibir “Sob consulta”.</small>
              </div>
              <div className="field">
                <label htmlFor={`work_shipping_${index}`}>Envio ou retirada</label>
                <input
                  id={`work_shipping_${index}`}
                  name={`work_shipping_${index}`}
                  maxLength={500}
                  placeholder="Ex.: retirada no ateliê ou envio para todo o Brasil"
                  aria-invalid={invalidField === `work_shipping_${index}` || undefined}
                />
              </div>
              <div className="field full">
                <label htmlFor={`work_description_${index}`}>Descrição *</label>
                <textarea
                  id={`work_description_${index}`}
                  name={`work_description_${index}`}
                  required
                  minLength={10}
                  maxLength={2000}
                  aria-invalid={invalidField === `work_description_${index}` || undefined}
                />
              </div>
              {[0, 1].map((photo) => (
                <div className="field" key={photo}>
                  <label htmlFor={`work_image_${index}_${photo}`}>
                    Imagem {photo + 1} · original de até {maxSourceMegabytes} MB
                  </label>
                  <input
                    id={`work_image_${index}_${photo}`}
                    name={`work_image_${index}_${photo}`}
                    type="file"
                    accept={accepted.join(",")}
                    aria-invalid={invalidField === `work_image_${index}_${photo}` || undefined}
                  />
                  <small>O site reduz automaticamente imagens acima de {maxMegapixels} MP.</small>
                </div>
              ))}
            </div>
          </fieldset>
        ))}

        <div className="full actions">
          {workCount < 3 && (
            <button className="button" type="button" onClick={() => setWorkCount((count) => count + 1)}>
              + Adicionar trabalho
            </button>
          )}
          {workCount > 1 && (
            <button className="button" type="button" onClick={() => setWorkCount((count) => count - 1)}>
              Remover último trabalho
            </button>
          )}
        </div>

        <fieldset className="full work-fieldset">
          <legend className="mono">Contatos no perfil público</legend>
          <p className="muted">Marque apenas os canais que você autoriza divulgar.</p>
          {[
            ["public_email", "Divulgar e-mail"],
            ["public_phone", "Divulgar telefone"],
            ["public_instagram", "Divulgar Instagram"],
            ["public_website", "Divulgar site ou portfólio"],
            ["public_whatsapp", "Divulgar WhatsApp"],
          ].map(([name, text]) => (
            <label className="check-row" key={name}>
              <input type="checkbox" name={name} />
              {text}
            </label>
          ))}
        </fieldset>
        <div className="honeypot" aria-hidden="true">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <label className="full check-row">
          <input type="checkbox" required name="consent" />
          <span>Autorizo a avaliação editorial e a publicação dos dados e imagens enviados. Declaro ter permissão para compartilhar o material e aceito as <Link href="/diretrizes" className="text-link">diretrizes de publicação</Link>.</span>
        </label>
        <div className="full">
          <button className="button primary" disabled={busy || !categories.length}>
            {busy ? "Enviando…" : "Enviar para avaliação →"}
          </button>
        </div>
      </fieldset>
      <p
        id="submission-status"
        className="status form-status"
        role={invalidField ? "alert" : "status"}
      >
        {state}
      </p>
    </form>
  );
}
