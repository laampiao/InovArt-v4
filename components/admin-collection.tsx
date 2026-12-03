"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase";
import { adminRequest } from "@/lib/api-client";
import { formatCentsForInput, parseBrlToCents } from "@/lib/currency";
import { editorialSchema, slugify } from "@/lib/validation";
import { FieldError, FormMessage, errorProps, useFormFeedback } from "@/components/form-feedback";
import { collectFieldErrors, type FieldErrors } from "@/lib/form-feedback";
import { CATEGORY_SELECTION } from "@/lib/archive";
import { splitArtisticTerms } from "@/lib/artistic-terms";
import { categoryLabel, sortCategories, type Category } from "@/lib/artistic-taxonomy";
import { TaxonomyField, taxonomyLevels } from "@/components/taxonomy-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Table = "artisans" | "works" | "categories";
const contactFields = [
  { name: "email", label: "E-mail", type: "email", limit: 254 },
  { name: "phone", label: "Telefone", type: "tel", limit: 32 },
  { name: "instagram", label: "Instagram", type: "text", limit: 100 },
  { name: "website_url", label: "Site ou portfólio", type: "url", limit: 500 },
  { name: "whatsapp", label: "WhatsApp com DDI e DDD", type: "tel", limit: 32 },
] as const;
const consentField = (name: typeof contactFields[number]["name"]) =>
  `public_${name === "website_url" ? "website" : name}` as const;
type ContactSetup = Partial<Record<typeof contactFields[number]["name"], string | null> &
  Record<ReturnType<typeof consentField>, boolean>>;
const parentKind = { area: null, category: "area", specialty: "category", technique: "specialty", legacy: null } as const;

type Row = {
  id: string;
  name?: string;
  title?: string;
  slug?: string;
  craft?: string;
  craft_category_id?: string | null;
  bio?: string;
  description?: string;
  city?: string | null;
  kind?: Category["kind"];
  parent_id?: string | null;
  aliases?: string[];
  artisan_contacts?: ContactSetup | null;
  quote?: string;
  year?: number;
  materials?: string[];
  tools?: string[];
  styles?: string[];
  genres?: string[];
  price_cents?: number | null;
  shipping_details?: string;
  artisan_id?: string;
  status?: string;
  featured?: boolean;
  artisan_categories?: { category_id: string }[];
  work_categories?: { category_id: string }[];
};

type PendingAction = { row: Row; action: "publish" | "archive" | "delete" };

export function AdminCollection({ table, title }: { table: Table; title: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [artisans, setArtisans] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null);
  const [message, setMessage] = useState("Consultando registros…");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const client = createClient();
    const selection =
      table === "artisans"
        ? "id,slug,name,craft,bio,city,quote,craft_category_id,featured,status,artisan_categories(category_id),artisan_contacts(email,phone,instagram,website_url,whatsapp,public_email,public_phone,public_instagram,public_website,public_whatsapp)"
        : table === "works"
          ? "id,slug,title,description,year,artisan_id,materials,tools,styles,genres,price_cents,shipping_details,featured,status,work_categories(category_id)"
          : "*";
    const [records, cats, people] = await Promise.all([
      client.from(table).select(selection).order("created_at", { ascending: false }).limit(100),
      client.from("categories").select(CATEGORY_SELECTION).order("name"),
      client.from("artisans").select("id,name").order("name"),
    ]);
    setRows((records.data || []) as unknown as Row[]);
    setCategories((cats.data || []) as Category[]);
    setArtisans((people.data || []) as Row[]);
    setMessage(
      records.error || cats.error || people.error
        ? "Não foi possível consultar todos os dados do catálogo."
        : `${records.data?.length || 0} registros.`,
    );
  }, [table]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function runAction({ row, action }: PendingAction) {
    setBusy(true);
    try {
      if (action === "delete") {
        await adminRequest("delete_category", { id: row.id });
        setMessage("Classificação excluída.");
      } else {
        const result = await adminRequest<{ cleanup_pending?: boolean }>(action, {
          table,
          id: row.id,
        });
        const confirmation = action === "publish" ? "Registro publicado." : "Registro arquivado.";
        setMessage(
          result.cleanup_pending
            ? `${confirmation} As imagens antigas aguardam a limpeza automática.`
            : confirmation,
        );
      }
      setPendingAction(null);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível alterar o registro.");
    } finally {
      setBusy(false);
    }
  }

  const actionLabel =
    pendingAction?.action === "publish"
      ? "Publicar"
      : pendingAction?.action === "archive"
        ? "Arquivar"
        : "Excluir";

  return (
    <div>
      <div className="actions">
        <button className="button primary" onClick={() => setSelected({ id: "" })}>
          + Novo {title}
        </button>
      </div>
      <p className="status" role="status">
        {message}
      </p>
      {selected && (
        <CollectionEditor
          key={selected.id || "new"}
          table={table}
          row={selected}
          categories={categories}
          artisans={artisans}
          onClose={() => setSelected(null)}
          onSaved={async () => {
            setSelected(null);
            await load();
          }}
        />
      )}

      <AlertDialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open && !busy) setPendingAction(null);
        }}
      >
        <AlertDialogContent className="window editorial-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {actionLabel} “{pendingAction?.row.name || pendingAction?.row.title}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction?.action === "publish"
                ? "O registro e suas imagens aprovadas passarão a aparecer no arquivo público."
                : pendingAction?.action === "archive"
                  ? "O registro deixará de aparecer no arquivo público. Esta ação pode ser revertida."
                  : "A categoria sairá dos menus de ofício e das relações editoriais. O nome histórico já gravado nos perfis será preservado."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="button" disabled={busy}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className={pendingAction?.action === "publish" ? "button primary" : "button"}
              disabled={busy}
              onClick={() => {
                if (pendingAction) void runAction(pendingAction);
              }}
            >
              {busy ? "Salvando…" : `Confirmar ${actionLabel.toLowerCase()}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="admin-list">
        {rows.map((row) => (
          <article className="window form-padding" key={row.id}>
            <span className="chip">{row.status || "Categoria"}</span>
            <h2>{row.name || row.title}</h2>
            <p className="muted">{row.craft || row.description}</p>
            <div className="actions">
              <button className="button" onClick={() => setSelected(row)}>
                Editar
              </button>
              {table === "categories" ? (
                <button
                  className="button admin-delete-button"
                  onClick={() => setPendingAction({ row, action: "delete" })}
                >
                  <Trash2 size={15} aria-hidden="true" /> Excluir
                </button>
              ) : (
                <>
                  {row.status !== "published" && (
                    <button
                      className="button primary"
                      onClick={() => setPendingAction({ row, action: "publish" })}
                    >
                      Publicar
                    </button>
                  )}
                  {row.status !== "archived" && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => setPendingAction({ row, action: "archive" })}
                    >
                      Arquivar
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function CollectionEditor({
  table,
  row,
  categories,
  artisans,
  onClose,
  onSaved,
}: {
  table: Table;
  row: Row;
  categories: Category[];
  artisans: Row[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const feedback = useFormFeedback();
  const { errors } = feedback;
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Category["kind"]>(row.kind ?? "area");
  const label = table === "works" ? "title" : "name";
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const selectedIds = [...new Set([
    ...(row.artisan_categories ?? []).map((item) => item.category_id),
    ...(row.work_categories ?? []).map((item) => item.category_id),
    ...(row.craft_category_id ? [row.craft_category_id] : []),
  ])];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const values: Record<string, unknown> = Object.fromEntries(data);
    values.slug = String(values.slug || slugify(String(values[label])));
    values.featured = data.get("featured") === "on";
    values.category_ids = data.getAll("category_ids");

    if (table === "artisans") {
      values.city = data.get("city");
      values.contacts = Object.fromEntries(contactFields.flatMap(({ name }) => [
        [name, data.get(name) || ""],
        [consentField(name), data.get(consentField(name)) === "on"],
      ]));
    }
    if (table === "categories") {
      values.parent_id = data.get("parent_id") || null;
      values.aliases = splitArtisticTerms(data.get("aliases"));
    }

    if (table === "works") {
      const price = parseBrlToCents(data.get("price"));

      for (const field of ["materials", "tools", "styles", "genres"]) {
        values[field] = splitArtisticTerms(data.get(field));
      }
      values.confirm_authorship = data.get("confirm_authorship") === "on";
      values.year = values.year ? Number(values.year) : null;
      values.price_cents = price;
      values.shipping_details = String(data.get("shipping_details") || "");
      delete values.price;
    }

    const parsed = editorialSchema.safeParse({ table, values });
    const found: FieldErrors = parsed.success ? {} : collectFieldErrors(parsed.error.issues, (path) =>
      String(path[1] === "contacts" ? path[2] : path[1] === "price_cents" ? "price" : path[1]));
    if (values.price_cents === -1) found.price = "Informe um preço válido, com no máximo duas casas decimais.";
    if (table !== "categories" && !row.id && !data.getAll("category_ids").length)
      found.category_ids = "Selecione ao menos uma classificação para o novo registro.";
    if (table === "categories" && parentKind[kind] && !values.parent_id) found.parent_id = "Escolha a classificação superior.";
    if (!parsed.success || Object.keys(found).length) {
      feedback.showErrors(form, found);
      return;
    }

    setBusy(true);
    feedback.setFeedback({ kind: "progress", text: "Salvando registro…" });
    try {
      await adminRequest("save", { ...parsed.data, id: row.id || undefined });
      await onSaved();
    } catch (error) {
      feedback.setFeedback({ kind: "error", text: error instanceof Error ? error.message : "Não foi possível salvar." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="window editor-form" onSubmit={save} noValidate
      onInput={(event) => feedback.clearField((event.target as HTMLInputElement).name)}>
      <div className="window-bar">{row.id ? "Editar registro" : "Novo rascunho"}</div>
      <fieldset className="form-grid form-padding form-reset" disabled={busy}>
        <div className="field">
          <label htmlFor="editor-name">{table === "works" ? "Título" : "Nome"} *</label>
          <input
            id="editor-name"
            name={label} {...errorProps(errors, label)}
            defaultValue={row.name || row.title || ""}
            minLength={2}
            maxLength={160}
            required
          /><FieldError errors={errors} name={label} />
        </div>
        <div className="field">
          <label htmlFor="editor-slug">Endereço curto</label>
          <input
            id="editor-slug"
            name="slug"
            defaultValue={row.slug || ""}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={180}
            placeholder="nome-do-registro" {...errorProps(errors, "slug")}
          /><FieldError errors={errors} name="slug" />
        </div>

        {table === "artisans" && (
          <>
            <div className="field">
              <label htmlFor="editor-city">Cidade (opcional)</label>
              <input id="editor-city" name="city" defaultValue={row.city || ""} maxLength={120} {...errorProps(errors, "city")} /><FieldError errors={errors} name="city" />
            </div>
            <fieldset className="full work-fieldset form-grid">
              <legend>Contatos e autorização de divulgação</legend>
              {contactFields.map(({ name, label, type, limit }) => (
                <div className="field" key={name}>
                  <label htmlFor={`editor-${name}`}>{label}</label>
                  <input id={`editor-${name}`} name={name} type={type} maxLength={limit}
                    defaultValue={row.artisan_contacts?.[name] ?? ""} {...errorProps(errors, name)} /><FieldError errors={errors} name={name} />
                  <label className="check-row">
                    <input name={consentField(name)} type="checkbox" defaultChecked={row.artisan_contacts?.[consentField(name)]} />
                    Divulgação autorizada
                  </label>
                </div>
              ))}
            </fieldset>
            <div className="field full">
              <label htmlFor="editor-bio">História *</label>
              <textarea
                id="editor-bio"
                name="bio" {...errorProps(errors, "bio")}
                defaultValue={row.bio || ""}
                minLength={40}
                maxLength={3000}
                required
              /><FieldError errors={errors} name="bio" />
            </div>
            <div className="field full">
              <label htmlFor="editor-quote">Citação</label>
              <textarea id="editor-quote" name="quote" defaultValue={row.quote || ""} maxLength={500} />
            </div>
          </>
        )}

        {table === "works" && (
          <>
            <div className="field">
              <label htmlFor="editor-artisan">Autoria *</label>
              <select id="editor-artisan" name="artisan_id" defaultValue={row.artisan_id || ""} required {...errorProps(errors, "artisan_id")}>
                <option value="">Escolha um perfil de artista</option>
                {artisans.map((artisan) => (
                  <option key={artisan.id} value={artisan.id}>
                    {artisan.name}
                  </option>
                ))}
              </select>
            </div>
            <FieldError errors={errors} name="artisan_id" />
            <div className="field">
              <label htmlFor="editor-year">Ano</label>
              <input
                id="editor-year"
                type="number"
                name="year" {...errorProps(errors, "year")}
                min={1900}
                max={2100}
                defaultValue={row.year || ""}
              /><FieldError errors={errors} name="year" />
            </div>
            <div className="field">
              <label htmlFor="editor-price">Preço em R$</label>
              <input
                id="editor-price"
                name="price" {...errorProps(errors, "price")}
                inputMode="decimal"
                defaultValue={formatCentsForInput(row.price_cents)}
                placeholder="Ex.: 120,00"
                maxLength={15}
              /><FieldError errors={errors} name="price" />
            </div>
            <div className="field">
              <label htmlFor="editor-shipping">Envio ou retirada</label>
              <input
                id="editor-shipping"
                name="shipping_details"
                defaultValue={row.shipping_details || ""}
                maxLength={500}
                placeholder="Ex.: retirada no ateliê"
              />
            </div>
            {([
              ["materials", "Materiais"], ["tools", "Ferramentas"], ["styles", "Estilos"], ["genres", "Gêneros"],
            ] as const).map(([field, text]) => (
              <div className="field" key={field}>
                <label htmlFor={`editor-${field}`}>{text} (separados por vírgula)</label>
                <input id={`editor-${field}`} name={field} defaultValue={row[field]?.join(", ") ?? ""} maxLength={1200} {...errorProps(errors, field)} /><FieldError errors={errors} name={field} />
              </div>
            ))}
            <label className="full check-row">
              <input name="confirm_authorship" type="checkbox" />
              Revisei a autoria humana sem IA, os créditos e a permissão de publicação desta obra.
            </label>
          </>
        )}

        {table === "categories" && <>
          <div className="field">
            <label htmlFor="editor-kind">Nível da classificação</label>
            <select id="editor-kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value as Category["kind"])}>
              {(Object.keys(taxonomyLevels) as Category["kind"][]).filter((value) => value !== "legacy" || row.kind === "legacy")
                .map((value) => <option key={value} value={value}>{taxonomyLevels[value]}</option>)}
            </select>
          </div>
          {parentKind[kind] && <div className="field">
            <label htmlFor="editor-parent">Classificação superior *</label>
            <select id="editor-parent" name="parent_id" key={kind} defaultValue={kind === row.kind ? row.parent_id || "" : ""} required {...errorProps(errors, "parent_id")}>
              <option value="" disabled>Selecione uma classificação</option>
              {sortCategories(categories).filter((category) => category.kind === parentKind[kind])
                .map((category) => <option key={category.id} value={category.id}>{categoryLabel(category, categoryMap)}</option>)}
            </select><FieldError errors={errors} name="parent_id" />
          </div>}
          <div className="field full">
            <label htmlFor="editor-aliases">Termos relacionados, separados por vírgula</label>
            <input id="editor-aliases" name="aliases" defaultValue={row.aliases?.join(", ") ?? ""} maxLength={1200} {...errorProps(errors, "aliases")} /><FieldError errors={errors} name="aliases" />
          </div>
        </>}

        {table !== "artisans" && (
          <div className="field full">
            <label htmlFor="editor-description">Descrição *</label>
            <textarea
              id="editor-description"
              name="description" {...errorProps(errors, "description")}
              defaultValue={row.description || ""}
              minLength={10}
              maxLength={2000}
              required
            /><FieldError errors={errors} name="description" />
          </div>
        )}

        {table !== "categories" && (
          <>
            <TaxonomyField categories={categories} name="category_ids" label="Classificação artística" selected={selectedIds} includeLegacy invalid={Boolean(errors.category_ids)} /><FieldError errors={errors} name="category_ids" />
            <label className="full check-row">
              <input name="featured" type="checkbox" defaultChecked={row.featured} />
              Destacar na página inicial
            </label>
          </>
        )}

        <div className="full actions">
          <button className="button primary" type="submit">
            {busy ? "Salvando…" : "Salvar registro"}
          </button>
          <button className="button" type="button" onClick={onClose}>
            Cancelar
          </button>
        </div>
        <div className="full"><FormMessage {...feedback} /></div>
      </fieldset>
    </form>
  );
}
