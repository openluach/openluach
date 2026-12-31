import type { EveningScreenData, ZmanCountdown } from "./types";

const ms = (iso: string) => new Date(iso).getTime();

/** « rotate » : à son tour parmi les autres écrans ; « hold » : seul à l'écran, jusqu'à la fin. */
export function countdownPhase(c: ZmanCountdown, now: number): "off" | "rotate" | "hold" {
  if (now < ms(c.starts_at) || now >= ms(c.ends_at)) return "off";
  return now >= ms(c.holds_at) ? "hold" : "rotate";
}

/** Le soir, c'est l'inverse : seul d'abord, puis à son tour. */
export function eveningPhase(e: EveningScreenData, now: number): "off" | "rotate" | "hold" {
  if (now < ms(e.starts_at) || now >= ms(e.ends_at)) return "off";
  return now < ms(e.holds_until) ? "hold" : "rotate";
}

/** Le temps qui reste, « 9:05 », ou null quand l'heure est passée. [part] : la part restante depuis le début. */
export function countdownLeft(c: ZmanCountdown, now: number): { text: string | null; part: number } {
  const left = Math.ceil((ms(c.at) - now) / 1000);
  if (left <= 0) return { text: null, part: 0 };
  return { text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, part: Math.min(1, (left * 1000) / (ms(c.at) - ms(c.starts_at))) };
}
