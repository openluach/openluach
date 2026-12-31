/** Noms de mois du contrat, dans l'ordre 1 (Nissan) … 13 (Adar II). Le 12 est « Adar » ou « Adar I ». */
export const MONTHS = [
  "Nisan", "Iyyar", "Sivan", "Tamuz", "Av", "Elul", "Tishrei", "Cheshvan", "Kislev", "Tevet", "Sh'vat", "Adar I", "Adar II",
] as const;

export function isLeapYear(year: number): boolean {
  return (7 * year + 1) % 19 < 7;
}

/** Nom du mois numéro [month] cette année-là. */
export function monthName(month: number, year: number): string {
  return month === 12 && !isLeapYear(year) ? "Adar" : MONTHS[month - 1];
}

/** Mois possibles, d'abord Tichri. Sans année, « Adar » seul : Adar I et II ne reviennent que les années de 13 mois. */
export function monthNames(year: number | null): string[] {
  const adar = year !== null && isLeapYear(year) ? ["Adar I", "Adar II"] : ["Adar"];
  return [...MONTHS.slice(6, 11), ...adar, ...MONTHS.slice(0, 6)];
}

/** Le même mois dans l'année donnée. "" quand « Adar » tombe dans une année qui en a deux : il faut choisir. */
export function fitMonth(month: string, year: number): string {
  if (!month.startsWith("Adar")) return month;
  if (!isLeapYear(year)) return "Adar";
  return month === "Adar" ? "" : month;
}

const HUNDREDS = ["", "ק", "ר", "ש", "ת", "תק", "תר", "תש", "תת", "תתק"];
const TENS = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
const UNITS = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
const FINALS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

/** 1 à 999 en lettres, sans ponctuation. 15 et 16 s'écrivent טו et טז. */
function letters(n: number): string {
  const rest = n % 100;
  const end = rest === 15 ? "טו" : rest === 16 ? "טז" : TENS[Math.floor(rest / 10)] + UNITS[rest % 10];
  return HUNDREDS[Math.floor(n / 100)] + end;
}

/** « ט״ו », « ה׳ » ; une année sans ses milliers : « תשפ״ז ». */
export function hebrewNumber(n: number): string {
  const text = letters(n % 1000);
  return text.length > 1 ? `${text.slice(0, -1)}״${text.slice(-1)}` : `${text}׳`;
}

export const dayLabel = (day: number, lang: string) => (lang === "he" ? hebrewNumber(day) : String(day));
/** Les années d'avant 5400 restent en chiffres : completeYear ne les lit pas en lettres. */
export const yearLabel = (year: number, lang: string) => (lang === "he" && year >= 5400 && year < 6000 ? hebrewNumber(year) : String(year));

/** Une année hébraïque entièrement tapée, « 5787 », « תשפ״ז » ou « ה׳תשפ״ז », sinon null. */
export function completeYear(text: string): number | null {
  if (/^[56]\d{3}$/.test(text.trim())) return Number(text);
  const typed = text.replace(/["'״׳”“’\s]/g, "").replace(/[ךםןףץ]/g, (c) => FINALS[c]);
  return lettersYear(typed.replace(/^ה/, "")); // le ה du début compte les milliers
}

/** L'ordre des lettres est libre : 5744 s'écrit aussi תשד״מ. À partir de ת, pour ne pas prendre un début de saisie pour une année. */
function lettersYear(typed: string): number | null {
  const sorted = [...typed].sort().join("");
  for (let n = 400; n < 1000; n++) if ([...letters(n)].sort().join("") === sorted) return 5000 + n;
  return null;
}

export interface HebrewParts { year: number | null; month: string; day: number }

/** Lit « 5787-Nisan-15 » ou « Nisan-15 ». */
export function parseHebrewKey(value: string | null | undefined): HebrewParts | null {
  const m = /^(?:(\d{4})-)?([A-Za-z' ]+)-(\d{1,2})$/.exec(value ?? "");
  if (!m) return null;
  const year = m[1] ? Number(m[1]) : null;
  const day = Number(m[3]);
  if (![...MONTHS, "Adar"].includes(m[2]) || day < 1 || day > 30) return null;
  return { year, month: m[2], day };
}

export function formatHebrewKey({ year, month, day }: HebrewParts): string {
  return `${year === null ? "" : `${year}-`}${month}-${day}`;
}

/** « 15 Nissan 5787 », ou « ט״ו בניסן תשפ״ז » en hébreu. */
function partsLabel(p: HebrewParts, t: (key: string) => string, lang: string): string {
  const month = t(`hebrew_months.${p.month}`);
  return [dayLabel(p.day, lang), lang === "he" ? `ב${month}` : month, p.year !== null && yearLabel(p.year, lang)].filter(Boolean).join(" ");
}

/** Texte lisible d'une date hébraïque du contrat ; une valeur inconnue est rendue telle quelle. */
export function hebrewKeyLabel(value: string, t: (key: string) => string, lang: string): string {
  const p = parseHebrewKey(value);
  if (!p) return value;
  return `${partsLabel(p, t, lang)}${p.year === null ? ` (${t("hebrew_date.every_year")})` : ""}`;
}

/** Du premier au dernier jour ; sans année, « chaque année » n'est dit qu'une fois. */
export function hebrewRangeLabel(from: string, to: string, t: (key: string, opts?: Record<string, unknown>) => string, lang: string): string {
  const [a, b] = [parseHebrewKey(from), parseHebrewKey(to)];
  if (!a || !b) return `${from} – ${to}`;
  const text = from === to ? partsLabel(a, t, lang) : t("hebrew_date.range", { from: partsLabel(a, t, lang), to: partsLabel(b, t, lang) });
  return a.year === null ? `${text} (${t("hebrew_date.every_year")})` : text;
}

// ---- Correspondance avec le calendrier civil. Les jours sont comptés depuis le 1er janvier 1970. ----

const DAY_MS = 86_400_000;
/** Veille du premier jour du calendrier hébraïque. */
const EPOCH = -1_373_427 - 719_163;

function delay(year: number): number {
  const months = Math.floor((235 * year - 234) / 19);
  const day = 29 * months + Math.floor((12_084 + 13_753 * months) / 25_920);
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
}

/** Le 1er Tichri. */
function newYear(year: number): number {
  const [before, here, after] = [delay(year - 1), delay(year), delay(year + 1)];
  return EPOCH + here + (after - here === 356 ? 2 : here - before === 382 ? 1 : 0);
}

const order = (year: number) => [7, 8, 9, 10, 11, 12, ...(isLeapYear(year) ? [13] : []), 1, 2, 3, 4, 5, 6];

function lengthOf(month: number, year: number): number {
  const days = (newYear(year + 1) - newYear(year)) % 10;
  if (month === 8) return days === 5 ? 30 : 29;
  if (month === 9) return days === 3 ? 29 : 30;
  if (month === 12) return isLeapYear(year) ? 30 : 29;
  return [2, 4, 6, 10, 13].includes(month) ? 29 : 30;
}

/** « Adar » sans précision est Adar II une année de 13 mois, comme sur la box. */
function numberOf(month: string, year: number): number {
  if (month === "Adar" || month === "Adar II") return isLeapYear(year) ? 13 : 12;
  return (MONTHS as readonly string[]).indexOf(month) + 1;
}

/** Jours du mois cette année-là ; sans année, le plus qu'il puisse avoir. */
export function monthLength(month: string, year: number | null): number {
  if (year !== null) return lengthOf(numberOf(month, year), year);
  return ["Iyyar", "Tamuz", "Elul", "Tevet", "Adar", "Adar II"].includes(month) ? 29 : 30;
}

/** « 2027-04-22 ». Le 30 d'un mois qui n'en a que 29 tombe le lendemain, comme sur la box. */
export function hebrewToCivil(month: string, day: number, year: number): string {
  const wanted = numberOf(month, year);
  let fixed = newYear(year) + day - 1;
  for (const m of order(year)) {
    if (m === wanted) break;
    fixed += lengthOf(m, year);
  }
  return new Date(fixed * DAY_MS).toISOString().slice(0, 10);
}

/** Le jour hébraïque en cours pendant cette journée civile, avant le coucher du soleil. Null si la date est incomplète. */
export function civilToHebrew(date: string): (HebrewParts & { year: number }) | null {
  const fixed = Math.floor(Date.parse(date) / DAY_MS);
  if (Number.isNaN(fixed) || date < "1300") return null;
  let year = Number(date.slice(0, 4)) + 3761;
  if (newYear(year) > fixed) year--;
  let rest = fixed - newYear(year);
  for (const m of order(year)) {
    const days = lengthOf(m, year);
    if (rest < days) return { year, month: monthName(m, year), day: rest + 1 };
    rest -= days;
  }
  return null;
}

export function civilAsHebrew(date: string, t: (key: string) => string, lang: string): string | null {
  const parts = civilToHebrew(date);
  return parts && partsLabel(parts, t, lang);
}
