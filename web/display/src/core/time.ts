/** « HH:MM » à l'heure de la synagogue, même si l'appareil est réglé sur un autre fuseau. */
export function formatTime(value: Date | string | null | undefined, tz?: string, seconds = false): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const options: Intl.DateTimeFormatOptions = {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(seconds ? { second: "2-digit" } : {}),
  };
  try {
    return new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: tz }).format(date);
  } catch {
    return new Intl.DateTimeFormat("fr-FR", options).format(date); // fuseau inconnu
  }
}
