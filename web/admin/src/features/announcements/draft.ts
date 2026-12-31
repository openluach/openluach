import { hebrewPeriodProblem } from "@/components/HebrewPeriod";
import { editedInstant, toZonedInput } from "@/lib/dates";
import { offsetOf } from "@/features/prayers/draft";
import type { RelativeDraft } from "@/features/prayers/RelativeFields";
import type { Announcement, AnnouncementInput } from "./useAnnouncements";

/** Comme la box : une annonce de chaque année dure moins que cela. */
const YEAR_MS = 365 * 86_400_000;

export type Hours = NonNullable<AnnouncementInput["hours"]>;
export type Moment = Hours["from"];

export interface MomentDraft extends RelativeDraft {
  kind: Moment["kind"];
  time: string;
}
export interface SpanDraft { from: MomentDraft; to: MomentDraft }

export interface AnnouncementDraft {
  title: string;
  body: string;
  language: string;
  image: number | null;
  imageOnly: boolean;
  dates: "civil" | "hebrew";
  /** Heure de la synagogue, « 2027-01-05T08:00 ». */
  startAt: string;
  endAt: string;
  yearly: boolean;
  hebrewFrom: string;
  hebrewTo: string;
  daily: "all" | "hours" | "weekly";
  hours: SpanDraft;
  weekly: SpanDraft & { fromDay: number; toDay: number };
  weekdays: number[];
  priority: AnnouncementInput["priority"];
  weight: string;
  seconds: string;
  full: boolean;
  exclusive: boolean;
  hidden: boolean;
}

function momentDraft(m?: Partial<Moment>): MomentDraft {
  const offset = m?.offset_min ?? 0;
  return {
    kind: m?.kind ?? "fixed", time: m?.time ?? "", anchor: m?.anchor ?? "sunset",
    minutes: String(Math.abs(offset)), side: offset > 0 ? "after" : "before",
  };
}

const toMoment = (m: MomentDraft): Moment =>
  m.kind === "fixed" ? { kind: "fixed", time: m.time } : { kind: "relative", anchor: m.anchor as Moment["anchor"], offset_min: offsetOf(m) };

/** Une ancienne annonce n'a pas les champs de la box. */
export function toDraft(a: Announcement | null, language: string, zone: string): AnnouncementDraft {
  const weekly = a?.hours?.from_day != null && a.hours.to_day != null;
  return {
    title: a?.title ?? "",
    body: a?.body_md ?? "",
    language: a?.language ?? language,
    image: a?.image_media_id ?? null,
    imageOnly: a?.image_only ?? false,
    dates: a?.hebrew_from ? "hebrew" : "civil",
    startAt: toZonedInput(a?.start_at ?? new Date(Date.now()).toISOString(), zone),
    endAt: toZonedInput(a?.end_at, zone),
    yearly: a?.yearly ?? false,
    hebrewFrom: a?.hebrew_from ?? "",
    hebrewTo: a?.hebrew_to ?? "",
    daily: weekly ? "weekly" : a?.hours ? "hours" : "all",
    hours: a?.hours && !weekly ? { from: momentDraft(a.hours.from), to: momentDraft(a.hours.to) } : { from: momentDraft(), to: momentDraft() },
    // Proposé : tout Chabbat.
    weekly: a?.hours && weekly
      ? { from: momentDraft(a.hours.from), to: momentDraft(a.hours.to), fromDay: a.hours.from_day!, toDay: a.hours.to_day! }
      : { from: momentDraft({ kind: "relative", anchor: "candle_lighting" }), to: momentDraft({ kind: "relative", anchor: "nightfall" }), fromDay: 5, toDay: 6 },
    weekdays: a?.weekdays ?? [],
    priority: a?.priority ?? "normal",
    weight: String(a?.weight ?? 3),
    seconds: a?.seconds == null ? "" : String(a.seconds),
    full: a?.full ?? false,
    exclusive: a?.exclusive ?? false,
    hidden: a?.hidden ?? false,
  };
}

/** Vrai si un réglage rangé dans « Plus de réglages » sert déjà. */
export function usesMore(d: AnnouncementDraft): boolean {
  return d.daily !== "all" || d.weekdays.length > 0 || d.seconds !== "" || d.full || d.exclusive || d.hidden || d.priority !== "normal" || d.weight !== "3";
}

/** Ce qui empêche d'enregistrer : la clé du message, et si le champ est dans « Plus de réglages ». */
export function problemOf(d: AnnouncementDraft, zone: string, initial: Announcement | null): { key: string; more: boolean } | null {
  const essential = (key: string) => ({ key, more: false });
  if (!d.title.trim()) return essential("errors.required");
  if (d.dates === "hebrew") {
    const key = hebrewPeriodProblem(d.hebrewFrom, d.hebrewTo);
    if (key) return essential(key);
  } else {
    if (!d.startAt) return essential("errors.date_required");
    const start = editedInstant(d.startAt, zone, initial?.start_at);
    const end = d.endAt ? editedInstant(d.endAt, zone, initial?.end_at) : null;
    if (end && end <= start) return essential("errors.end_before_start");
    if (d.yearly && !end) return essential("errors.yearly_end");
    if (d.yearly && Date.parse(end!) - Date.parse(start) >= YEAR_MS) return essential("errors.yearly_long");
  }
  const span = d.daily === "all" ? null : d[d.daily];
  if (span && [span.from, span.to].some((m) => m.kind === "fixed" && !m.time)) return { key: "errors.required", more: true };
  if (d.daily === "hours" && JSON.stringify(toMoment(d.hours.from)) === JSON.stringify(toMoment(d.hours.to))) return { key: "errors.same_hours", more: true };
  return null;
}

export function toInput(d: AnnouncementDraft, zone: string, initial: Announcement | null): AnnouncementInput {
  const hebrew = d.dates === "hebrew";
  // En dates hébraïques, le début et la fin civils ne comptent pas, mais le contrat veut un début : on garde l'ancien.
  const start = hebrew ? initial?.start_at ?? new Date(Date.now()).toISOString() : editedInstant(d.startAt, zone, initial?.start_at);
  const end = hebrew ? initial?.end_at ?? null : d.endAt ? editedInstant(d.endAt, zone, initial?.end_at) : null;
  const common: AnnouncementInput = {
    title: d.title.trim(), body_md: d.body, language: d.language, start_at: start, end_at: end, priority: d.priority, weight: Number(d.weight),
  };
  const hours: Hours | null = d.daily === "all" ? null
    : d.daily === "hours" ? { from: toMoment(d.hours.from), to: toMoment(d.hours.to), from_day: null, to_day: null }
    : { from: toMoment(d.weekly.from), to: toMoment(d.weekly.to), from_day: d.weekly.fromDay, to_day: d.weekly.toDay };
  return {
    ...common,
    image_media_id: d.image,
    image_only: d.imageOnly && d.image !== null,
    hebrew_from: hebrew ? d.hebrewFrom : null,
    hebrew_to: hebrew ? d.hebrewTo : null,
    yearly: !hebrew && d.yearly,
    weekdays: d.daily !== "weekly" && d.weekdays.length > 0 ? d.weekdays : null,
    hours,
    seconds: d.seconds === "" ? null : Number(d.seconds),
    full: d.full,
    exclusive: d.exclusive,
    hidden: d.hidden,
  };
}
