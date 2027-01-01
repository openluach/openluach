import i18n from "@/lib/i18n";

/** De loin, les conseils ne sont pas les mêmes : il n'est plus question du Wi-Fi de la synagogue. */
const places = import.meta.env.MODE === "remote" ? ["remote.errors", "errors"] : ["errors"];

/**
 * La box répond « nom_du_champ : raison en français ». Le nom est traduit ; la raison n'est
 * montrée qu'en français. Des détails sans cette forme passent tels quels.
 */
function readable(details: string): string {
  const [, field, reason] = /^([a-z][\w.]*) : (.+)$/s.exec(details) ?? [];
  if (!field) return details;
  const key = [field.replaceAll(".", "_"), field.split(".").pop()].find((k) => i18n.exists(`fields.${k}`));
  const label = key ? i18n.t(`fields.${key}`) : field;
  return i18n.resolvedLanguage === "fr" ? `${label} : ${reason}` : label;
}

/** Une erreur dont `message` est déjà traduit et montrable tel quel. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number, details?: string) {
    const known = places.map((place) => `${place}.${code}`).find((key) => i18n.exists(key));
    const text = i18n.t(known ?? (status >= 500 ? "errors.server" : "errors.unknown"));
    super(details ? `${text} (${readable(details)})` : text);
    this.name = "ApiError";
  }
}

/** Traduit une réponse d'erreur { error, details } du serveur. */
export function apiError(body: unknown, response: Pick<Response, "status">): ApiError {
  const b = (body && typeof body === "object" ? body : {}) as { error?: unknown; details?: unknown };
  const code = typeof b.error === "string" ? b.error : `http_${response.status}`;
  return new ApiError(code, response.status, typeof b.details === "string" ? b.details : undefined);
}

export function messageOf(e: unknown): string {
  return e instanceof Error && e.message ? e.message : i18n.t("errors.unknown");
}
