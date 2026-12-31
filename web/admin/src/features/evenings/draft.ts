import type { components } from "@openluach/shared";
import { changedFields, validMinutes, type Range } from "@/lib/minutes";

export type Evenings = components["schemas"]["Evenings"];
export type Part = "omer" | "chanukah";
export const PARTS: Part[] = ["omer", "chanukah"];

/** Ce que la box accepte ; les mêmes bornes que Evenings.kt. */
export const RANGES = { offset_min: [0, 120], hold_min: [0, 180] } satisfies Record<string, Range>;
export type Minutes = keyof typeof RANGES;
export const MINUTES: Minutes[] = ["offset_min", "hold_min"];
/** Le vendredi de Hanouka, l'écran arrive au moins ces minutes avant l'allumage de Chabbat. */
export const FRIDAY_MIN = 15;

export type Values = Record<Minutes, string> & Record<"on" | "full" | "blessing" | "baomer" | "shel", boolean> & { from: "sunset" | "nightfall" };
export type Changes = Record<Part, Partial<Values>>;
export const NO_CHANGES: Changes = { omer: {}, chanukah: {} };

/** Ce que garde la box, avec par-dessus ce qui a été changé ici. */
export function valuesOf(saved: Evenings, changes: Changes, part: Part): Values {
  const s: components["schemas"]["EveningSettings"] & { baomer?: boolean; shel?: boolean; from?: Values["from"] } = saved[part] ?? {};
  return {
    on: s.on ?? false, full: s.full ?? false, blessing: s.blessing ?? false, baomer: s.baomer ?? false, shel: s.shel ?? false,
    from: s.from ?? "sunset", offset_min: String(s.offset_min ?? 0), hold_min: String(s.hold_min ?? 30),
    ...changes[part],
  };
}

export const validValues = (v: Values) => MINUTES.every((k) => validMinutes(v[k], RANGES[k]));

/** Seulement ce qui a changé : la box garde le reste, même modifié ailleurs entre-temps. */
export function toInput(saved: Evenings, changes: Changes): Evenings {
  const out: Record<string, object> = {};
  for (const part of PARTS) {
    const changed = changedFields(valuesOf(saved, NO_CHANGES, part), changes[part], MINUTES);
    if (changed) out[part] = changed;
  }
  return out;
}
