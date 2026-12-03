export const publicContactLabels = {
  email: "E-mail",
  phone: "Telefone",
  instagram: "Instagram",
  website: "Site ou portfólio",
  whatsapp: "WhatsApp",
} as const;

export function contactWebsite(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function contactWhatsApp(value: string) {
  if (!/^\+?[\d\s().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export function contactLink(kind: string, value: string) {
  switch (kind) {
    case "email":
      return /^[^\s?&#@]+@[^\s?&#@]+\.[^\s?&#@]+$/.test(value)
        ? `mailto:${encodeURIComponent(value).replace("%40", "@")}`
        : null;
    case "phone": {
      const number = value.replace(/[^+\d]/g, "");
      return /^\+?\d{6,20}$/.test(number) ? `tel:${number}` : null;
    }
    case "instagram": {
      const handle = value.replace(/^@/, "");
      return /^[\w.]{1,30}$/.test(handle) ? `https://www.instagram.com/${handle}/` : null;
    }
    case "website":
      return contactWebsite(value);
    case "whatsapp": {
      const number = contactWhatsApp(value);
      return number ? `https://wa.me/${number}` : null;
    }
    default:
      return null;
  }
}
