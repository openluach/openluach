import { formatInstant, fromZonedInput, toZonedInput } from "@/lib/dates";
import { civilToHebrew, hebrewRangeLabel, hebrewToCivil, parseHebrewKey } from "@/lib/hebrew";
import { relativeLabel } from "@/features/prayers/draft";
import { anchorKey, WEEKDAY, type Anchor } from "@/features/prayers/dayTypes";
import type { Moment } from "./draft";
import type { Announcement } from "./useAnnouncements";

export type State = "current" | "upcoming" | "past" | "draft";

/** Début et fin (exclue) d'un passage de l'annonce, en millisecondes. */
type Span = [from: number, to: number];

const DAY_MS = 86_400_000;
/** Heure retenue pour le coucher du soleil : le téléphone ne le calcule pas. L'écran, lui, suit le vrai. */
const DUSK = "18:00";

function shiftYear(instant: number, by: number, zone: string): number {
  const wall = new Date(`${toZonedInput(new Date(instant).toISOString(), zone)}Z`);
  const month = wall.getUTCMonth();
  wall.setUTCFullYear(wall.getUTCFullYear() + by);
  if (wall.getUTCMonth() !== month) wall.setUTCDate(0); // 29 février : le 28, comme sur la box
  return Date.parse(fromZonedInput(wall.toISOString().slice(0, 16), zone));
}

function spans(a: Announcement, now: number, zone: string): Span[] {
  const today = toZonedInput(new Date(now).toISOString(), zone).slice(0, 10);
  const [from, to] = [parseHebrewKey(a.hebrew_from), parseHebrewKey(a.hebrew_to)];
  if (from && to) {
    const dusk = (month: string, day: number, year: number, shift: number) =>
      Date.parse(fromZonedInput(`${new Date(Date.parse(hebrewToCivil(month, day, year)) - shift * DAY_MS).toISOString().slice(0, 10)}T${DUSK}`, zone));
    const here = civilToHebrew(today)!.year;
    const years = from.year === null ? [here - 1, here, here + 1] : [from.year];
    return years.map((year): Span => {
      const start = dusk(from.month, from.day, year, 1);
      const end = dusk(to.month, to.day, to.year ?? year, 0);
      return [start, end > start ? end : dusk(to.month, to.day, year + 1, 0)];
    });
  }
  const start = Date.parse(a.start_at);
  const end = a.end_at ? Date.parse(a.end_at) : Infinity;
  if (!a.yearly || end === Infinity) return [[start, end]];
  const by = Number(today.slice(0, 4)) - Number(toZonedInput(a.start_at, zone).slice(0, 4));
  // Jamais avant la première année.
  return [by - 1, by, by + 1].filter((n) => n >= 0).concat(by < -1 ? [0] : []).map((n): Span => [shiftYear(start, n, zone), shiftYear(end, n, zone)]);
}

/** Où en est la période de l'annonce ; ses jours et ses heures n'y changent rien. */
export function stateOf(a: Announcement, now: number, zone: string): State {
  if (a.hidden) return "draft";
  const all = spans(a, now, zone);
  if (all.some(([from, to]) => from <= now && now < to)) return "current";
  return all.some(([from]) => from > now) ? "upcoming" : "past";
}

type T = (key: string, opts?: Record<string, unknown>) => string;

export function periodLabel(a: Announcement, t: T, lang: string, zone: string): string {
  if (a.hebrew_from && a.hebrew_to) return hebrewRangeLabel(a.hebrew_from, a.hebrew_to, t, lang);
  const from = formatInstant(a.start_at, lang, zone);
  if (!a.end_at) return t("announcements.period.since", { from });
  if (!a.yearly) return t("announcements.period.range", { from, to: formatInstant(a.end_at, lang, zone) });
  const short = (iso: string) => new Date(iso).toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: zone });
  return `${t("announcements.period.range", { from: short(a.start_at), to: short(a.end_at) })} (${t("hebrew_date.every_year")})`;
}

/** Pour une annonce, l'allumage est celui du jour même, et non celui du Chabbat qui vient. */
export const anchorText = (anchor: Anchor, t: T) => t(anchor === "candle_lighting" ? "announcements.candle_lighting" : anchorKey(anchor, WEEKDAY, false));

const momentLabel = (m: Moment, t: T) => (m.kind === "fixed" ? m.time ?? "—" : relativeLabel(anchorText(m.anchor ?? "sunset", t), m.offset_min ?? 0, t));

/** Les jours, les heures et ce que l'annonce a de particulier. */
export function detailsOf(a: Announcement, t: T): string[] {
  const { hours } = a;
  const day = (n: number) => t(`weekdays.${n}`);
  const weekly = hours?.from_day != null && hours.to_day != null;
  return [
    hours && (weekly
      ? t("announcements.period.weekly", { fromDay: day(hours.from_day!), from: momentLabel(hours.from, t), toDay: day(hours.to_day!), to: momentLabel(hours.to, t) })
      : t("announcements.period.range", { from: momentLabel(hours.from, t), to: momentLabel(hours.to, t) })),
    a.weekdays?.length && a.weekdays.map(day).join(", "),
    a.exclusive && t("announcements.exclusive_short"),
    a.full && t("announcements.full_short"),
    a.seconds && t("announcements.seconds_short", { count: a.seconds }),
  ].filter((x): x is string => typeof x === "string");
}
