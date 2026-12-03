import { z } from "zod";
import { AUTHORSHIP_POLICY_VERSION, PREVIOUS_AUTHORSHIP_POLICY_VERSION, authorshipDeclarations } from "./authorship.ts";
import { contactWhatsApp, contactWebsite } from "./contact-channels.ts";
import {
  SUBMISSION_IMAGES_MAX_BYTES,
  SUBMISSION_IMAGE_MAX_BYTES,
  SUBMISSION_IMAGE_TYPES,
} from "./image-policy.ts";
export {
  assertImageDimensions,
  assertSourceImageDimensions,
  identifyImage,
  readImageDimensions,
} from "./image.ts";
export * from "./image-policy.ts";
export const contactSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(120),
  email: z.string().trim().email("Informe um endereço de e-mail válido.").max(254),
  subject: z.string().trim().min(2, "Informe o assunto da mensagem.").max(160),
  message: z.string().trim().min(10, "Informe uma mensagem com pelo menos 10 caracteres.").max(3000),
});
const categoryIds = z.array(z.string().uuid()).max(20).refine(
  (ids) => new Set(ids).size === ids.length, "Selecione cada termo apenas uma vez.",
);
const descriptors = z.array(z.string().trim().min(1).max(80)).max(15);
const workDescriptors = {
  tools: descriptors.default([]),
  styles: descriptors.default([]),
  genres: descriptors.default([]),
};
const contactFields = {
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(32).default(""),
  instagram: z.string().trim().max(100).default(""),
  public_email: z.boolean().default(false),
  public_phone: z.boolean().default(false),
  public_instagram: z.boolean().default(false),
};
const extraContacts = {
  website_url: z.string().trim().max(500).default("").transform((value, context) => {
    if (!value) return "";
    const website = contactWebsite(value);
    if (website && website.length <= 500) return website;
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Informe um site com endereço HTTPS." });
    return z.NEVER;
  }),
  whatsapp: z.string().trim().max(32).default("").transform((value, context) => {
    if (!value) return "";
    const number = contactWhatsApp(value);
    if (number) return number;
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Informe o WhatsApp com código do país e DDD." });
    return z.NEVER;
  }),
  public_website: z.boolean().default(false),
  public_whatsapp: z.boolean().default(false),
};
const baseWork = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(10).max(2000),
  materials: descriptors,
  price_cents: z.number().int().min(0).max(999999999).nullable().default(null),
  shipping_details: z.string().trim().max(500).default(""),
});
const baseSubmission = z.object({
  name: z.string().trim().min(2).max(120),
  bio: z.string().trim().min(40).max(3000),
  consent: z.literal(true),
  ...contactFields,
});

const classifiedSubmission = baseSubmission.extend({
  city: z.string().trim().max(120).default(""),
  ...extraContacts,
  category_ids: categoryIds.refine((ids) => ids.length > 0, "Selecione ao menos uma área ou especialidade."),
});
const classifiedWork = baseWork.extend({
  ...workDescriptors,
  category_ids: categoryIds.refine((ids) => ids.length > 0, "Classifique este trabalho."),
});
export const submissionSchema = classifiedSubmission.extend({
  authorship_policy_version: z.literal(AUTHORSHIP_POLICY_VERSION),
  works: z.array(classifiedWork.extend({
    authorship: z.literal("human_original", { errorMap: () => ({ message: "Aceite a declaração de autoria humana sem IA." }) }),
  })).min(1).max(3),
});

const previousSubmissionSchema = classifiedSubmission.extend({
  authorship_policy_version: z.literal(PREVIOUS_AUTHORSHIP_POLICY_VERSION),
  works: z.array(classifiedWork.extend({
    authorship: z.enum([authorshipDeclarations[0].value, authorshipDeclarations[1].value]),
    assistance_notes: z.string().trim().max(1500).default(""),
  }).superRefine((work, context) => {
    if (work.authorship === "human_assisted" && work.assistance_notes.length < 10) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["assistance_notes"], message: "Descreva como a IA foi usada e sua contribuição criativa." });
    }
    if (work.authorship === "human_original" && work.assistance_notes) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["assistance_notes"], message: "Remova o relato de assistência ou atualize a declaração de autoria." });
    }
  })).min(1).max(3),
});

// Only persisted upload sessions prepared before the updated form may use this schema.
export const legacySubmissionSchema = baseSubmission.extend({
  craft_category_id: z.string().uuid(),
  works: z.array(baseWork).min(1).max(3),
});
export const finalizableSubmissionSchema = z.union([submissionSchema, previousSubmissionSchema, legacySubmissionSchema]);
export const submissionFilesSchema = z.array(z.object({
  field:z.string().regex(/^(portrait|work_[0-2]_[01])$/),
  type:z.enum(SUBMISSION_IMAGE_TYPES),
  size:z.number().int().min(1).max(SUBMISSION_IMAGE_MAX_BYTES),
})).max(7).superRefine((files,context)=>{
  const fields=new Set<string>();
  let total=0;
  for(const file of files){
    if(fields.has(file.field))context.addIssue({code:"custom",message:"Arquivo duplicado.",path:[files.indexOf(file),"field"]});
    fields.add(file.field);total+=file.size;
  }
  if(total>SUBMISSION_IMAGES_MAX_BYTES)context.addIssue({code:"custom",message:"O envio ultrapassa o limite total de 35 MB."});
});
export const editorialSchema = z.discriminatedUnion("table", [
  z.object({ table: z.literal("categories"), values: z.object({
    name: z.string().trim().min(2).max(120), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180),
    description: z.string().trim().min(10).max(2000),
    kind: z.enum(["area", "category", "specialty", "technique", "legacy"]).optional(),
    parent_id: z.string().uuid().nullable().optional(), aliases: descriptors.optional(),
  }) }),
  z.object({ table: z.literal("artisans"), values: z.object({
    name: z.string().trim().min(2).max(120), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180),
    bio: z.string().trim().min(40).max(3000), city: z.string().trim().max(120).optional(),
    quote: z.string().max(500).default(""), featured: z.boolean().default(false),
    category_ids: categoryIds, craft_category_id: z.string().uuid().optional(),
    contacts: z.object({ ...contactFields, email: z.string().trim().email().max(254).or(z.literal("")), ...extraContacts }).optional(),
  }) }),
  z.object({ table: z.literal("works"), values: z.object({
    title: z.string().trim().min(2).max(160), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180),
    description: z.string().trim().min(10).max(2000), artisan_id: z.string().uuid(), materials: descriptors,
    year: z.number().int().min(1900).max(2100).nullable(), price_cents: z.number().int().min(0).max(999999999).nullable(),
    shipping_details: z.string().trim().max(500).default(""), featured: z.boolean().default(false),
    category_ids: categoryIds, ...workDescriptors, confirm_authorship: z.boolean().default(false),
  }) }),
]);
export function slugify(value:string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""); }
