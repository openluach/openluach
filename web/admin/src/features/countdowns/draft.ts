import type { components } from "@openluach/shared";
import { changedFields, validMinutes, type Range } from "@/lib/minutes";

export type Countdowns = components["schemas"]["Countdowns"];
export type Part = "netz" | "shma";
export type Minutes = "start_min" | "hold_min" | "after_min";
export type Flag = "on" | "full" | "visible" | "mga" | "gra";

/** Ce que la box accepte ; les mêmes bornes que Countdowns.kt. */
export const RANGES: Record<Minutes, Range> = { start_min: [1, 60], hold_min: [0, 60], after_min: [0, 30] };
export const MINUTES = Object.keys(RANGES) as Minutes[];

/** Les minutes restent du texte tant qu'on tape. */
export type Values = Record<Minutes, string> & Record<Flag, boolean>;
export type Changes = Record<Part, Partial<Values>>;
export const NO_CHANGES: Changes = { netz: {}, shma: {} };

/** Ce que garde la box, avec par-dessus ce qui a été changé ici. */
export function valuesOf(saved: Countdowns, changes: Changes, part: Part): Values {
  const s: components["schemas"]["CountdownSettings"] & { visible?: boolean; mga?: boolean; gra?: boolean } = saved[part] ?? {};
  return {
    on: s.on ?? false, full: s.full ?? false, visible: s.visible ?? false, mga: s.mga ?? false, gra: s.gra ?? false,
    start_min: String(s.start_min ?? 10), hold_min: String(s.hold_min ?? 5), after_min: String(s.after_min ?? 2),
    ...changes[part],
  };
}

export type Problem = "bad_minutes" | "hold_too_long" | "need_opinion";

export function problemOf(part: Part, v: Values): Problem | null {
  if (!MINUTES.every((k) => validMinutes(v[k], RANGES[k]))) return "bad_minutes";
  if (Number(v.hold_min) > Number(v.start_min)) return "hold_too_long";
  if (part === "shma" && v.on && !v.mga && !v.gra) return "need_opinion";
  return null;
}

/** Seulement ce qui a changé : la box garde le reste, même modifié ailleurs entre-temps. */
export function toInput(saved: Countdowns, changes: Changes): Countdowns {
  const out: Countdowns = {};
  for (const part of ["netz", "shma"] as const) {
    const changed = changedFields(valuesOf(saved, NO_CHANGES, part), changes[part], MINUTES);
    if (changed) out[part] = changed;
  }
  return out;
}

/** Quand l'écran arrive, reste seul et s'en va, autour de cette heure. `holds` manque s'il n'est jamais seul. */
export function moments(at: string, v: Values): { starts: string; holds?: string; ends: string } {
  const shift = (min: number) => new Date(Date.parse(at) + min * 60_000).toISOString();
  const [start, hold, after] = MINUTES.map((k) => Number(v[k]));
  return { starts: shift(-start), holds: hold + after > 0 ? shift(-hold) : undefined, ends: shift(after) };
}
