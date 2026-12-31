import type { NextService } from "./types";

/** Un office commencé reste annoncé cinq minutes, sauf si le suivant commence. */
const STARTED_MS = 5 * 60_000;

export type Wait =
  | { kind: "now" }
  | { kind: "minutes"; minutes: number }
  | { kind: "hours"; hours: number; minutes: number }
  | { kind: "tomorrow" }
  | { kind: "day"; at: Date };

export function pickNext(services: NextService[] | undefined, now: number): NextService | undefined {
  const list = (services ?? []).filter((s) => new Date(s.at).getTime() + STARTED_MS > now);
  const started = list.filter((s) => new Date(s.at).getTime() <= now);
  return started.length ? started[started.length - 1] : list[0];
}

/** Le jour civil à la synagogue, compté depuis 1970. */
function dayNumber(time: number, tz: string): number {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(time)).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function waitFor(at: string, now: number, tz: string): Wait {
  const time = new Date(at).getTime();
  const minutes = Math.ceil((time - now) / 60_000);
  if (minutes <= 0) return { kind: "now" };
  const days = dayNumber(time, tz) - dayNumber(now, tz);
  if (minutes < 60) return { kind: "minutes", minutes };
  if (days === 0) return { kind: "hours", hours: Math.floor(minutes / 60), minutes: minutes % 60 };
  return days === 1 ? { kind: "tomorrow" } : { kind: "day", at: new Date(time) };
}
