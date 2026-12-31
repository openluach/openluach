import type { SiteConfig, SiteConfigInput } from "@/lib/site";

/** city_id d'un lieu saisi à la main. */
export const CUSTOM_CITY = "custom";

/** Les champs du formulaire ; les nombres restent du texte tant qu'on tape. */
export interface SiteDraft {
  name: string; city_id: string; latitude: string; longitude: string; elevation_m: string;
  timezone: string; israel: boolean; primary_language: string; candles: string; havdalah_opinion: string; vertical: boolean;
  /** Pendant Chabbat et les fêtes. */
  shabbat_mode: SiteConfig["shabbat_mode"];
  /** Numéro de l'image, ou null. */
  logo: number | null;
}

export function toSiteDraft(s: SiteConfig): SiteDraft {
  return {
    name: s.name,
    city_id: s.city_id ?? CUSTOM_CITY,
    latitude: String(s.latitude),
    longitude: String(s.longitude),
    elevation_m: String(s.elevation_m ?? 0),
    timezone: s.timezone,
    israel: s.israel ?? false,
    primary_language: s.primary_language,
    candles: String(s.candle_lighting_offset_min ?? 18),
    havdalah_opinion: s.havdalah_opinion ?? "tset_8.5deg",
    vertical: s.vertical ?? false,
    shabbat_mode: s.shabbat_mode,
    logo: s.logo_media_id ?? null,
  };
}

/**
 * Seulement ce qui a changé. Pour une nouvelle ville, le serveur remplit le lieu ; les minutes
 * d'allumage affichées sont envoyées avec, sinon il remettrait celles de la ville.
 */
export function siteChanges(draft: SiteDraft, site: SiteConfig): SiteConfigInput {
  const before = toSiteDraft(site);
  const changed = (key: keyof SiteDraft) => draft[key] !== before[key];
  const moved = changed("city_id");
  const out: SiteConfigInput = {};
  if (draft.name.trim() !== before.name) out.name = draft.name.trim();
  if (moved) out.city_id = draft.city_id;
  if (draft.city_id === CUSTOM_CITY) {
    if (moved || changed("latitude")) out.latitude = Number(draft.latitude);
    if (moved || changed("longitude")) out.longitude = Number(draft.longitude);
    if (moved || changed("elevation_m")) out.elevation_m = Number(draft.elevation_m);
    if (moved || changed("timezone")) out.timezone = draft.timezone;
    if (moved || changed("israel")) out.israel = draft.israel;
  }
  if (moved || changed("candles")) out.candle_lighting_offset_min = Number(draft.candles);
  if (changed("primary_language")) out.primary_language = draft.primary_language;
  if (changed("havdalah_opinion")) out.havdalah_opinion = draft.havdalah_opinion;
  if (changed("vertical")) out.vertical = draft.vertical;
  if (changed("shabbat_mode")) out.shabbat_mode = draft.shabbat_mode;
  if (changed("logo")) out.logo_media_id = draft.logo;
  return out;
}

const PLACE = ["city_id", "latitude", "longitude", "elevation_m", "timezone", "israel"] as const;

export function sameSiteDraft(a: SiteDraft, b: SiteDraft): boolean {
  return (Object.keys(a) as (keyof SiteDraft)[]).every((key) => a[key] === b[key]);
}

/**
 * Reprend les valeurs du serveur [next] dans la saisie [draft] partie de [base], sans toucher à ce
 * que l'utilisateur a changé. Le lieu va d'un bloc, avec l'allumage quand la ville vient d'être choisie.
 */
export function mergeSiteDraft(draft: SiteDraft, base: SiteDraft, next: SiteDraft): SiteDraft {
  const touched = new Set((Object.keys(next) as (keyof SiteDraft)[]).filter((key) => draft[key] !== base[key]));
  if (touched.has("city_id")) touched.add("candles");
  if (PLACE.some((key) => touched.has(key))) PLACE.forEach((key) => touched.add(key));
  return { ...next, ...Object.fromEntries([...touched].map((key) => [key, draft[key]])) };
}
