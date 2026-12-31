import type { TFunction } from "i18next";
import type { DayTime, DisplayData, Zmanim } from "./types";

const USUAL = [
  "alot_hashachar_72", "misheyakir", "sunrise", "sof_zman_shma_mga", "sof_zman_shma_gra", "sof_zman_tfila_gra",
  "chatzot", "mincha_gedola", "mincha_ketana", "plag_mincha", "sunset", "tset_3_stars",
] as const;

/** Les horaires choisis par la synagogue ; avec un serveur qui ne les envoie pas, la liste habituelle. */
export function dayTimes(data: Pick<DisplayData, "day_times" | "zmanim">, t: TFunction): DayTime[] {
  return data.day_times ?? USUAL.map((key) => ({ key, label: t(`shul.z.${key}`), at: (data.zmanim as Zmanim)[key] ?? null }));
}

/** Les plus demandés, affichés en grand : le premier choisi de chaque ligne. */
const KEY = [["sunrise", "sunrise_visible"], ["sunset", "sunset_visible"], ["tset_3_stars", "tset_8_5", "tset_72"]];

export function splitKeyTimes(times: DayTime[]): { key: DayTime[]; others: DayTime[] } {
  const key = KEY.map((keys) => keys.map((k) => times.find((time) => time.key === k)).find(Boolean)).filter((time): time is DayTime => !!time);
  return { key, others: times.filter((time) => key.indexOf(time) < 0) };
}

/** Des pages de longueurs voisines : 13 horaires font 7 et 6, pas 12 et 1. */
export function evenPages<T>(items: T[], max: number): T[][] {
  const count = Math.ceil(items.length / max);
  const size = Math.ceil(items.length / count);
  return Array.from({ length: count || 0 }, (_, i) => items.slice(i * size, i * size + size));
}
