const DAY_MS = 86_400_000;

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function knownZone(zone: string): boolean {
  try {
    Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Écart entre l'heure affichée dans ce fuseau et l'heure UTC, à cet instant. */
function offsetAt(instant: number, zone: string): number {
  const parts = Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - Math.floor(instant / 1000) * 1000;
}

/** Date ISO → valeur d'un champ datetime-local, à l'heure de ce fuseau. */
export function toZonedInput(iso: string | null | undefined, zone: string): string {
  const instant = Date.parse(iso ?? "");
  return Number.isNaN(instant) ? "" : new Date(instant + offsetAt(instant, zone)).toISOString().slice(0, 16);
}

/**
 * Valeur d'un champ datetime-local → date ISO. Une heure qui existe deux fois (retour à l'heure
 * d'hiver) est la première ; une heure sautée au printemps est reportée d'autant.
 */
export function fromZonedInput(value: string, zone: string): string {
  const wall = Date.parse(`${value}Z`);
  const before = offsetAt(wall - DAY_MS, zone);
  const after = offsetAt(wall + DAY_MS, zone);
  const offset = [before, after].find((o) => offsetAt(wall - o, zone) === o) ?? before;
  return new Date(wall - offset).toISOString();
}

/** Comme fromZonedInput, mais un champ laissé tel quel garde exactement l'instant d'origine. */
export function editedInstant(value: string, zone: string, original?: string | null): string {
  return original && toZonedInput(original, zone) === value ? new Date(original).toISOString() : fromZonedInput(value, zone);
}

export function formatInstant(iso: string, lang: string, zone: string): string {
  return new Date(iso).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short", timeZone: zone });
}

/** « 2027-01-05 » en toutes lettres, sans glisser d'un jour selon le fuseau. */
export function formatCivil(date: string, lang: string, weekday = false): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Date(y, m - 1, d).toLocaleDateString(lang, { weekday: weekday ? "long" : undefined, day: "numeric", month: "long", year: "numeric" });
}
