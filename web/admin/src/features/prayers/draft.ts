import { anchorKey, guessEve, isSpecial, presetNamed, SHABBAT, spansWeek, WEEKDAY, type Period, type Preset } from "./dayTypes";
import type { RelativeDraft } from "./RelativeFields";
import type { Prayer, PrayerInput, PrayerTime } from "./usePrayers";

export const ROUNDINGS = ["none", "closest", "up", "down"] as const;
export const PERIODS: Period[] = ["ten_days", "selichot_sephardi", "selichot_ashkenazi"];
export const MAX_TIMES = 20;

/** Un minyan tel que le formulaire le montre. */
export interface MinyanDraft extends RelativeDraft {
  key: number;
  kind: PrayerTime["kind"];
  winter: string;
  summer: string;
  /** L'heure d'été est différente. Sinon `winter` vaut toute l'année. */
  seasonal: boolean;
  /** Heures importées que le champ ne sait pas montrer, comme « 25:70 ». */
  oldWinter?: string;
  oldSummer?: string;
}

export interface PrayerDraft {
  service: string;
  /** Nom écrit à la main, et non choisi dans la liste. */
  freeName: boolean;
  /** Le dernier nom prêt choisi : ce qu'il a rempli s'efface si on en choisit un autre. */
  preset: Preset | undefined;
  dayCode: number;
  isClass: boolean;
  minyanim: MinyanDraft[];
  rounding: PrayerInput["rounding"];
  /** Jour dont on prend le zman : « » = le jour même, « 0 » à « 6 », « earliest » ou « latest ». */
  reference: string;
  /** Laquelle des deux périodes compte. */
  dates: "civil" | "hebrew";
  hebrewFrom: string;
  hebrewTo: string;
  validFrom: string;
  validTo: string;
  roshChodeshOnly: boolean;
  /** La veille ; null = pas encore choisi, deviné d'après le nom. */
  eve: boolean | null;
  weekdays: number[];
  /** « ask » : il faut encore choisir. */
  period: Period | "ask" | null;
  /** Qui donne le cours. */
  teacher: string;
  description: string;
  length: string;
  daysBefore: number | null;
  hidden: boolean;
}

let nextKey = 1;

const readableTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

export function newMinyan(time?: PrayerTime): MinyanDraft {
  const winter = time?.winter ?? time?.summer ?? "";
  const summer = time?.summer ?? winter;
  const offset = time?.offset_min ?? 0;
  return {
    key: nextKey++,
    kind: time?.kind ?? "fixed",
    winter: readableTime(winter) ? winter : "",
    summer: readableTime(summer) ? summer : "",
    oldWinter: winter && !readableTime(winter) ? winter : undefined,
    oldSummer: summer && !readableTime(summer) ? summer : undefined,
    seasonal: summer !== winter,
    anchor: time?.anchor ?? "sunset",
    minutes: String(Math.abs(offset)),
    side: offset > 0 ? "after" : "before",
  };
}

/** L'office enregistré a-t-il lieu la veille ? */
export const heldOnEve = (p: Prayer) => p.day_code !== WEEKDAY && (p.eve ?? guessEve(p.day_code, p.service, p.reference_day));

/** Un ancien enregistrement peut ne pas avoir les champs ajoutés depuis. */
export function toDraft(p: Prayer | null, dayCode = WEEKDAY, isClass = false): PrayerDraft {
  const day = p?.day_code ?? dayCode;
  const eve = p && day !== WEEKDAY ? heldOnEve(p) : null;
  let reference = p?.reference_week ?? (p?.reference_day == null ? "" : String(p.reference_day));
  // Pour Chabbat, le jour même de l'office n'a pas besoin d'être dit.
  if (day === SHABBAT && reference === (eve ? "5" : "6")) reference = "";
  return {
    service: p?.service ?? "",
    freeName: p !== null && !presetNamed(day, p.service),
    preset: p && !p.is_class ? presetNamed(day, p.service) : undefined,
    dayCode: day,
    isClass: p?.is_class ?? isClass,
    minyanim: p?.minyanim.length ? p.minyanim.map(newMinyan) : [newMinyan()],
    rounding: p?.rounding ?? "none",
    reference,
    dates: p?.hebrew_from ? "hebrew" : "civil",
    hebrewFrom: p?.hebrew_from ?? "",
    hebrewTo: p?.hebrew_to ?? "",
    validFrom: p?.valid_from ?? "",
    validTo: p?.valid_to ?? "",
    roshChodeshOnly: p?.rosh_chodesh_only ?? false,
    eve,
    weekdays: p?.weekdays ?? [],
    period: p?.period ?? null,
    teacher: p?.teacher ?? "",
    description: p?.description ?? "",
    length: p?.length_min == null ? "" : String(p.length_min),
    daysBefore: p?.days_before ?? null,
    hidden: p?.hidden ?? false,
  };
}

export const draftOnEve = (d: PrayerDraft) => d.dayCode !== WEEKDAY && (d.eve ?? guessEve(d.dayCode, d.service));

/** Chabbat garde un jour de référence déjà enregistré ; ailleurs, la box n'en tient pas compte. */
export const hasReference = (d: PrayerDraft) => spansWeek(d.dayCode) || (d.dayCode === SHABBAT && d.reference !== "");

export function offsetOf({ minutes, side }: Pick<RelativeDraft, "minutes" | "side">): number {
  const n = Number(minutes) || 0;
  return side === "before" && n !== 0 ? -n : n;
}

export function toInput(d: PrayerDraft): PrayerInput {
  const week = d.reference === "earliest" || d.reference === "latest" ? d.reference : null;
  const spans = spansWeek(d.dayCode);
  return {
    day_code: d.dayCode,
    service: d.service.trim(),
    is_class: d.isClass,
    minyanim: d.minyanim.map((m): PrayerTime => {
      if (m.kind === "none") return { kind: "none" };
      if (m.kind === "fixed") return { kind: "fixed", winter: m.winter, summer: m.seasonal ? m.summer : m.winter };
      return { kind: "relative", anchor: m.anchor, offset_min: offsetOf(m) };
    }),
    rounding: d.rounding,
    reference_day: hasReference(d) && d.reference !== "" && !week ? Number(d.reference) : null,
    reference_week: spans ? week : null,
    valid_from: (d.dates === "civil" && d.validFrom) || null,
    valid_to: (d.dates === "civil" && d.validTo) || null,
    hebrew_from: d.dates === "hebrew" ? d.hebrewFrom : null,
    hebrew_to: d.dates === "hebrew" ? d.hebrewTo : null,
    rosh_chodesh_only: d.roshChodeshOnly,
    eve: d.dayCode === WEEKDAY ? null : draftOnEve(d),
    weekdays: spans && d.weekdays.length > 0 ? d.weekdays : null,
    period: d.period === "ask" ? null : d.period,
    teacher: d.teacher.trim(),
    description: d.description.trim(),
    length_min: d.length === "" ? null : Number(d.length),
    days_before: isSpecial(d.dayCode) ? d.daysBefore : null,
    hidden: d.hidden,
  };
}

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Ce que [from] avait rempli tout seul s'efface ; ce que [to] sait se remplit ; le reste ne bouge pas. */
function refill(d: PrayerDraft, from: Preset | undefined, to: Preset | undefined): PrayerDraft {
  const next = { ...d, preset: to };
  if (from?.weekdays && sameDays(from.weekdays, d.weekdays)) next.weekdays = [];
  if (from?.rosh) next.roshChodeshOnly = false;
  if (from?.period && (from.period === "ask" || from.period === d.period)) next.period = null;
  if (to?.weekdays) next.weekdays = to.weekdays;
  if (to?.rosh) next.roshChodeshOnly = true;
  if (to?.period) next.period = to.period;
  return next;
}

/** Choisit un nom prêt, ou, avec null, un nom à écrire : il part de l'ancien nom et en garde les réglages. */
export function chooseName(d: PrayerDraft, name: string | null): PrayerDraft {
  if (name === null) return { ...d, freeName: true, eve: d.service && d.dayCode !== WEEKDAY ? draftOnEve(d) : null };
  const to = presetNamed(d.dayCode, name);
  return { ...refill(d, d.preset, to), freeName: false, service: name, eve: to?.eve ?? null };
}

/**
 * Change le type de jour. Un nom prêt qui n'existe pas pour ce jour est à rechoisir ; un nom écrit reste,
 * avec ses réglages. La veille choisie à la main reste aussi.
 */
export function chooseDay(d: PrayerDraft, dayCode: number): PrayerDraft {
  const leavesWeek = spansWeek(d.dayCode) && !spansWeek(dayCode);
  const moved: PrayerDraft = {
    ...d, dayCode,
    reference: spansWeek(dayCode) && spansWeek(d.dayCode) ? d.reference : "",
    // « Chabbat précédent » n'a de sens que pour un office de la semaine.
    minyanim: leavesWeek ? d.minyanim.map((m) => (m.anchor === "last_candle_lighting" ? { ...m, anchor: "candle_lighting" } : m)) : d.minyanim,
  };
  if (d.freeName || d.isClass || !d.service) return moved;
  const from = d.preset;
  const to = presetNamed(dayCode, d.service);
  const byHand = from !== undefined && d.eve !== null && d.eve !== from.eve;
  return { ...refill(moved, from, to), service: to ? d.service : "", eve: to ? (byHand ? d.eve : to.eve) : null };
}

export const hasRelative = (d: PrayerDraft) => d.minyanim.some((m) => m.kind === "relative");

/** Vrai si un réglage montré dans « Plus de réglages » sert déjà. */
export function usesMore(d: PrayerDraft): boolean {
  return (hasRelative(d) && (d.rounding !== "none" || (hasReference(d) && d.reference !== ""))) || d.dates === "hebrew" || d.validFrom !== "" || d.validTo !== ""
    || d.roshChodeshOnly || (!d.isClass && spansWeek(d.dayCode) && d.weekdays.length > 0) || (d.period !== null && d.period !== "ask")
    || (!d.isClass && (d.description !== "" || d.length !== "")) || (isSpecial(d.dayCode) && d.daysBefore !== null) || d.hidden;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

/** « 08:00 », « 18:00 (été 19:30) », « 20 min avant : Coucher du soleil ». */
export function timeLabel(time: PrayerTime, dayCode: number, onEve: boolean, t: T): string {
  if (time.kind === "none") return t("prayers.time_kinds.none");
  if (time.kind === "fixed") {
    const winter = time.winter ?? time.summer ?? "—";
    return !time.summer || time.summer === winter ? winter : t("prayers.summary.seasonal", { winter, summer: time.summer });
  }
  return relativeLabel(t(anchorKey(time.anchor ?? "sunset", dayCode, onEve)), time.offset_min ?? 0, t);
}

export function relativeLabel(anchor: string, offset: number, t: T): string {
  if (offset === 0) return anchor;
  return t(offset < 0 ? "prayers.summary.before" : "prayers.summary.after", { min: Math.abs(offset), anchor });
}
