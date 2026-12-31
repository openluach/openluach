import type { components } from "@openluach/shared";

export type DayTimeChoice = components["schemas"]["DayTimeChoice"];

const GROUPS: [string, string[]][] = [
  ["morning", ["alot_90", "alot_72_min", "alot_hashachar_72", "misheyakir", "sunrise", "sunrise_visible", "sof_zman_shma_mga", "sof_zman_shma_gra", "sof_zman_tfila_mga", "sof_zman_tfila_gra"]],
  ["afternoon", ["chatzot", "mincha_gedola", "mincha_ketana", "plag_mincha"]],
  ["evening", ["sunset", "sunset_visible", "tset_3_stars", "tset_8_5", "tset_72", "chatzot_night"]],
  ["holy", ["candle_lighting", "holy_end", "holy_end_rt", "holy_end_rt_zmaniyot"]],
  ["fasts", ["fast_begins", "fast_ends"]],
  ["pesach", ["chametz_eat_mga", "chametz_eat_gra", "chametz_burn_mga", "chametz_burn_gra"]],
];

/** Les horaires rangés par moment. Un horaire que cette page ne connaît pas va dans « Autres », jamais perdu. */
export function groupTimes(items: DayTimeChoice[]): { id: string; items: DayTimeChoice[] }[] {
  const known = GROUPS.map(([id, keys]) => ({ id, items: items.filter((i) => keys.includes(i.key)) }));
  const others = items.filter((i) => !GROUPS.some(([, keys]) => keys.includes(i.key)));
  return [...known, { id: "others", items: others }].filter((g) => g.items.length > 0);
}

/** Au-delà, la bande du bas passe en plusieurs pages (voir DayTimesStrip.tsx, côté tableau). */
export const STRIP_MAX = 10;
/** Le premier choisi de chaque ligne est affiché en grand, hors de la bande (voir dayTimes.ts, côté tableau). */
const IN_LARGE = [["sunrise", "sunrise_visible"], ["sunset", "sunset_visible"], ["tset_3_stars", "tset_8_5", "tset_72"]];

/** Combien d'horaires choisis passent dans la bande du bas un jour ordinaire. */
export function stripCount(items: DayTimeChoice[], isOn: (i: DayTimeChoice) => boolean): number {
  const daily = items.filter((i) => isOn(i) && !i.only_some_days).map((i) => i.key);
  return daily.length - IN_LARGE.filter((keys) => keys.some((k) => daily.includes(k))).length;
}
