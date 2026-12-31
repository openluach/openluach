import { describe, expect, it } from "vitest";
import i18n from "@/lib/i18n";
import { civilToHebrew, completeYear, hebrewKeyLabel, hebrewNumber, hebrewRangeLabel, hebrewToCivil, isLeapYear, monthLength } from "./hebrew";

describe("calendrier hébraïque", () => {
  // Le calendrier d'Intl (ICU) est une autre source que la nôtre. Il se trompe d'un jour de novembre 2045 à
  // novembre 2046 (la box, elle, est d'accord avec nous) : on s'arrête avant.
  const intl = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const NAMES: Record<string, string> = { Tishri: "Tishrei", Heshvan: "Cheshvan", Iyar: "Iyyar", Shevat: "Sh'vat" };
  const other = (date: string) => {
    const get = (type: string) => intl.formatToParts(new Date(date)).find((p) => p.type === type)!.value;
    return { year: Number(get("year")), month: NAMES[get("month")] ?? get("month"), day: Number(get("day")) };
  };

  it("est d'accord avec Intl chaque jour de 1900 à 2045, dans les deux sens", () => {
    for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2045, 0, 1); t += 86_400_000) {
      const date = new Date(t).toISOString().slice(0, 10);
      const ours = civilToHebrew(date)!;
      const theirs = other(date);
      if (ours.year !== theirs.year || ours.month !== theirs.month || ours.day !== theirs.day) expect(ours, date).toEqual(theirs);
      const back = hebrewToCivil(ours.month, ours.day, ours.year);
      if (back !== date) expect(back).toBe(date);
    }
  }, 60_000);

  it("connaît les mois courts et longs, et les années de 13 mois", () => {
    expect([5784, 5785, 5787].map(isLeapYear)).toEqual([true, false, true]);
    expect([monthLength("Cheshvan", 5784), monthLength("Cheshvan", 5785), monthLength("Kislev", 5784)]).toEqual([29, 30, 29]);
    expect([monthLength("Adar I", 5784), monthLength("Adar II", 5784), monthLength("Adar", 5785), monthLength("Adar", null)]).toEqual([30, 29, 29, 29]);
  });

  it("comme la box : « Adar » est Adar II, et le 30 d'un mois court tombe le lendemain", () => {
    expect(hebrewToCivil("Adar", 14, 5784)).toBe(hebrewToCivil("Adar II", 14, 5784));
    expect(hebrewToCivil("Cheshvan", 30, 5784)).toBe(hebrewToCivil("Kislev", 1, 5784));
    expect(civilToHebrew("")).toBeNull();
    expect(civilToHebrew("2027-0")).toBeNull();
  });
});

describe("en lettres", () => {
  it.each([[1, "א׳"], [15, "ט״ו"], [16, "ט״ז"], [30, "ל׳"], [5787, "תשפ״ז"], [5800, "ת״ת"], [5715, "תשט״ו"]])("%i → %s", (n, text) => expect(hebrewNumber(n)).toBe(text));

  it("chaque année écrite est relue", () => {
    for (let year = 5400; year < 6000; year++) {
      expect(completeYear(hebrewNumber(year)), String(year)).toBe(year);
      expect(completeYear(`ה'${hebrewNumber(year)}`), String(year)).toBe(year);
    }
  });
  it.each([["תשד״מ", 5744], ["תש״ם", 5740], ['תשפ"ז', 5787], ["התשפז", 5787], ["5787", 5787]])("lit aussi %s", (text, year) => expect(completeYear(text)).toBe(year));
  it.each(["", "ז", "578", "4999", "תשזק", "abc", "57870"])("refuse « %s »", (text) => expect(completeYear(text)).toBeNull());

  it("écrit une date ou une période selon la langue", async () => {
    const label = async (lang: string, from: string, to: string) => {
      await i18n.changeLanguage(lang);
      return [hebrewKeyLabel(from, i18n.t, lang), hebrewRangeLabel(from, to, i18n.t, lang)];
    };
    expect(await label("fr", "5787-Nisan-15", "5787-Nisan-21")).toEqual(["15 Nissan 5787", "du 15 Nissan 5787 au 21 Nissan 5787"]);
    expect(await label("he", "Nisan-15", "Nisan-15")).toEqual(["ט״ו בניסן (מדי שנה)", "ט״ו בניסן (מדי שנה)"]);
  });
});
