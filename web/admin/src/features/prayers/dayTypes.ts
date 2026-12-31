import type { Prayer, PrayerTime } from "./usePrayers";

export type Anchor = NonNullable<PrayerTime["anchor"]>;
export type Period = NonNullable<Prayer["period"]>;

export const WEEKDAY = 1;
export const SHABBAT = 2;
const KIPPUR = 12;

/** Les types de jour, avec les codes de la box (DayTypes.kt), dans l'ordre du calendrier. */
export const DAY_GROUPS = [
  { key: "usual", codes: [WEEKDAY, SHABBAT] },
  { key: "tishri", codes: [11, 24, 18, KIPPUR, 13, 27, 14, 35, 15, 28, 36] },
  { key: "winter", codes: [9, 19, 23, 8, 10] },
  { key: "pesach", codes: [16, 29, 17, 21, 30] },
  { key: "iyar", codes: [25, 26, 6, 32] },
  { key: "summer", codes: [22, 31, 20, 7] },
];
export const DAY_CODES = DAY_GROUPS.flatMap((g) => g.codes);

const DIASPORA_ONLY = [27, 28, 36, 29, 30, 31];
const ISRAEL_ONLY = [15];
const HOLIDAYS = [11, 24, 13, 27, 15, 28, 36, 16, 29, 21, 30, 22, 31];

/** Vrai si ce jour existe là où est la synagogue ; tous, si on ne le sait pas. */
export const existsIn = (code: number, israel: boolean | undefined) =>
  israel === undefined || !(israel ? DIASPORA_ONLY : ISRAEL_ONLY).includes(code);

/** Types qui couvrent plusieurs jours : on peut y choisir des jours de la semaine et un jour de référence. */
export const spansWeek = (code: number) => [WEEKDAY, 9, 14, 17].includes(code);
/** Kippour et les jours de Yom Tov : seuls leurs offices s'affichent. */
export const isHoliday = (code: number) => code === KIPPUR || HOLIDAYS.includes(code);
/** Comme SHOFAR dans DayPlan.kt. */
export const isShofar = (name: string) => /שופר|shofar|chofar/i.test(name);
export const isSpecial = (code: number) => code !== WEEKDAY && code !== SHABBAT;

/** Un nom prêt, et ce qu'il dit déjà du jour de l'office. */
export interface Preset {
  name: string;
  eve: boolean;
  weekdays?: number[];
  rosh?: boolean;
  /** « ask » : à choisir, car cela dépend de la communauté. */
  period?: Period | "ask";
}
const at = (name: string, more: Partial<Preset> = {}): Preset => ({ name, eve: false, ...more });
const eve = (name: string): Preset => at(name, { eve: true });

const PLAIN = [at("שחרית"), at("מנחה"), at("ערבית")];
const HOLIDAY = [eve("מנחה ערב חג"), eve("ערבית חג"), at("שחרית חג"), at("מנחה חג"), at("ערבית צאת החג")];
const SECOND_DAY = [eve("ערבית חג"), at("שחרית חג"), at("מנחה חג"), at("ערבית מוצאי חג")];
const PURIM = [
  eve("מנחה ערב פורים"), eve("ערבית פורים"), eve("קריאת מגילה לילה"),
  at("שחרית פורים"), at("קריאת מגילה יום"), at("מנחה פורים"), at("ערבית מוצאי פורים"),
];

const PRESETS: Record<number, Preset[]> = {
  [WEEKDAY]: [
    ...PLAIN,
    at("שחרית שני וחמישי", { weekdays: [1, 4] }), at("שחרית יום שישי", { weekdays: [5] }), at("שחרית ראש חודש", { rosh: true }),
    at("שחרית יום ראשון", { weekdays: [0] }), at("סליחות", { period: "ask" }), at("שחרית עשרת ימי תשובה", { period: "ten_days" }),
  ],
  [SHABBAT]: [
    eve("שיר השירים"), eve("מנחה ערב שבת"), eve("קבלת שבת"), eve("ערבית של שבת"), at("שחרית שבת"), at("קריאת התורה"), at("מוסף"),
    at("מנחה שבת"), at("סעודה שלישית"), at("תהילים"), at("ערבית מוצ\"ש"),
  ],
  11: [
    eve("שחרית ערב חג"), eve("מנחה ערב חג"), eve("ערבית חג"), at("שחרית חג"), at("תקיעת שופר"), at("מנחה חג"), at("תשליך"),
  ],
  24: [eve("ערבית חג"), at("שחרית חג"), at("תקיעת שופר"), at("מנחה חג"), at("ערבית מוצאי חג")],
  [KIPPUR]: [
    eve("שחרית ערב יום כיפור"), eve("מנחה ערב יום כיפור"), eve("כל נדרי"),
    at("שחרית כיפור"), at("מנחה כיפור"), at("נעילה"), at("ערבית צאת כיפור"),
  ],
  13: HOLIDAY, 15: HOLIDAY, 16: HOLIDAY, 21: HOLIDAY,
  22: [...HOLIDAY.slice(0, 2), eve("תיקון"), ...HOLIDAY.slice(2)],
  27: SECOND_DAY, 29: SECOND_DAY, 30: SECOND_DAY, 31: SECOND_DAY, 36: SECOND_DAY,
  28: HOLIDAY.slice(0, 4),
  35: [eve("מנחה ערב הושענא רבא"), eve("ערבית הושענא רבא"), eve("תיקון ליל הושענא רבא"), at("שחרית הושענא רבא")],
  9: [...PLAIN, at("הדלקת נרות"), at("שחרית ראש חודש", { rosh: true })],
  8: PURIM, 10: PURIM,
  7: [eve("מנחה ערב תשעה באב"), eve("ערבית ליל תשעה באב"), eve("קינות"), ...PLAIN],
};
export const presetsOf = (code: number): Preset[] => PRESETS[code] ?? PLAIN;
export const presetNamed = (code: number, name: string) => presetsOf(code).find((p) => p.name === name);

// Les mêmes que dans Schedule.kt ; un test le vérifie.
const SHABBAT_EVE = /ערב שבת|ער["״]?ש|ע["״]ש|קבלת שבת|שיר השירים|ערבית (של|ליל) שבת|veille|erev|eve of|kabb?alat|vendredi|friday/i;
const HOLIDAY_EVE = /ערב |ליל|כל נדרי|^ערבית (חג|פורים|הושענא)|תיקון|קינות|veille|erev|eve of|kol nidr/i;
export const EVE_PATTERNS = { SHABBAT_EVE, HOLIDAY_EVE };

/** L'office a-t-il lieu la veille ? Comme la box le devine quand rien ne le dit. */
export function guessEve(code: number, name: string, referenceDay?: number | null): boolean {
  if (code === WEEKDAY) return false;
  if (code === SHABBAT) return referenceDay === 5 || SHABBAT_EVE.test(name);
  return HOLIDAY_EVE.test(name);
}

const COMMON: Anchor[] = ["sunrise", "sunset", "nightfall", "tzeit_72", "candle_lighting"];
const OTHERS: Anchor[] = [
  "alot", "misheyakir", "shma_mga", "shma_gra", "tfila_mga", "tfila_gra", "chatzot", "mincha_gedola", "mincha_ketana", "plag", "chatzot_night",
];
/** Les repères proposés pour ce jour, plus celui déjà choisi. */
export function anchorsFor(code: number, chosen: Anchor): { common: Anchor[]; others: Anchor[] } {
  const last = spansWeek(code) || chosen === "last_candle_lighting";
  return { common: last ? [...COMMON, "last_candle_lighting"] : COMMON, others: OTHERS };
}

/** La même valeur se dit « sortie des étoiles », « de Chabbat » ou « de la fête » selon le jour. */
export function anchorKey(anchor: Anchor, code: number, onEve: boolean): string {
  const day = code === SHABBAT ? "shabbat" : code === KIPPUR ? "kippur" : HOLIDAYS.includes(code) ? "holiday" : null;
  const varies = anchor === "candle_lighting" || (anchor === "nightfall" && !onEve);
  return `prayers.anchors.${anchor}${varies && day ? `_${day}` : ""}`;
}

type T = (key: string, opts?: Record<string, unknown>) => string;
export const dayName = (code: number, t: T) => (DAY_CODES.includes(code) ? t(`prayers.types.${code}`) : t("prayers.other_type", { code }));
