import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import i18n from "@/lib/i18n";
import { anchorKey, anchorsFor, DAY_CODES, EVE_PATTERNS, existsIn, guessEve, isSpecial, presetsOf, spansWeek } from "./dayTypes";

const kotlin = (file: string) => readFileSync(`../../android/board/src/main/kotlin/com/openluach/board/${file}.kt`, "utf8");

it("connaît les mêmes types de jour que la box", () => {
  const source = kotlin("DayTypes");
  const special = [...source.matchAll(/^ {8}(\d+) to Rule/gm)].map((m) => Number(m[1]));
  expect(DAY_CODES.filter(isSpecial).sort()).toEqual(special.sort());
  expect(new Set(DAY_CODES).size).toBe(31);
  const spans = /spansWeek: Set<Int> = setOf\(WEEKDAY, ([\d, ]+)\)/.exec(source)![1].split(", ").map(Number);
  expect(DAY_CODES.filter(spansWeek).sort()).toEqual([1, ...spans].sort());
});

it("devine la veille comme la box", () => {
  const source = kotlin("Schedule");
  for (const [name, pattern] of Object.entries(EVE_PATTERNS)) {
    const text = new RegExp(`${name} = Regex\\("(.+)", RegexOption`).exec(source)![1].replaceAll('\\"', '"');
    expect(pattern.source, name).toBe(text);
  }
  expect(guessEve(2, "מנחה", 5)).toBe(true);
  expect(guessEve(1, "קבלת שבת")).toBe(false);
});

it("propose les 17 repères, « Chabbat précédent » seulement où il a un sens", () => {
  const known = /enum class Anchor \{([\s\S]*?)\n\}/.exec(kotlin("Schedule"))![1].replace(/\/\*\*.*?\*\//g, "").match(/[A-Z][A-Z_0-9]+/g)!.map((a) => a.toLowerCase());
  const all = (code: number) => Object.values(anchorsFor(code, "sunset")).flat();
  expect(all(1).sort()).toEqual(known.sort());
  expect(known).toHaveLength(17);
  expect(all(2)).not.toContain("last_candle_lighting");
  for (const code of DAY_CODES) expect(all(code)).toHaveLength(spansWeek(code) ? 17 : 16);
  expect(all(17)).toContain("last_candle_lighting");
  expect(anchorKey("nightfall", 2, false)).toBe("prayers.anchors.nightfall_shabbat");
  expect(anchorKey("nightfall", 2, true)).toBe("prayers.anchors.nightfall");
  expect(anchorKey("nightfall", 18, false)).toBe("prayers.anchors.nightfall");
  expect(anchorKey("candle_lighting", 13, true)).toBe("prayers.anchors.candle_lighting_holiday");
});

it("cache les jours qui n'existent pas là où est la synagogue", () => {
  const missing = (israel: boolean) => DAY_CODES.filter((c) => !existsIn(c, israel));
  expect(missing(true)).toEqual([27, 28, 36, 29, 30, 31]);
  expect(missing(false)).toEqual([15]);
  expect(DAY_CODES.every((c) => existsIn(c, undefined))).toBe(true);
});

it("a des noms prêts sans doublon, et tous les textes dans les trois langues", () => {
  for (const code of DAY_CODES) {
    const names = presetsOf(code).map((p) => p.name);
    expect(new Set(names).size, String(code)).toBe(names.length);
    expect(names.length).toBeGreaterThan(2);
  }
  const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  const [fr, he, en] = ["fr", "he", "en"].map((l) => keys(i18n.getResource(l, i18n.options.defaultNS as string, "prayers")).sort());
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
  for (const code of DAY_CODES) expect(fr).toContain(`types.${code}`);
  for (const code of DAY_CODES) for (const a of Object.values(anchorsFor(code, "sunset")).flat()) for (const e of [true, false]) expect(i18n.exists(anchorKey(a, code, e))).toBe(true);
});
