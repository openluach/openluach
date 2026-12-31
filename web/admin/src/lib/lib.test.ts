/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import fr from "@/locales/fr/admin.json";
import en from "@/locales/en/admin.json";
import he from "@/locales/he/admin.json";
import { formatHebrewKey, monthNames, parseHebrewKey } from "./hebrew";
import i18n from "@/lib/i18n";
import { ApiError } from "./errors";
import { editedInstant, fromZonedInput, toZonedInput } from "./dates";
import { mergeSiteDraft, siteChanges, toSiteDraft } from "./siteDraft";
import type { SiteConfig } from "./site";
import { SITE } from "@/test-server";

function flat(tree: object, prefix = ""): Record<string, string> {
  return Object.fromEntries(Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "object" ? Object.entries(flat(v, `${prefix}${k}.`)) : [[prefix + k, v as string]]));
}
const vars = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort();

describe("traductions", () => {
  const base = flat(fr);
  it.each([["en", en], ["he", he]])("%s a les mêmes clés et variables que fr", (_, tree) => {
    const other = flat(tree);
    expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
    for (const key of Object.keys(base)) {
      expect(other[key], key).not.toBe("");
      expect(vars(other[key]), key).toEqual(vars(base[key]));
    }
  });

  it("toute clé écrite en toutes lettres dans le code existe", () => {
    const sources = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const used = Object.entries(sources).filter(([f]) => !f.includes(".test."))
      .flatMap(([, code]) => [...code.matchAll(/(?:\bt\(|labelKey: |i18n\.t\()"([\w.]+)"/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(100);
    expect([...new Set(used)].filter((k) => !(k in base))).toEqual([]);
  });
});

describe("dates hébraïques", () => {
  it.each(["5787-Nisan-15", "Nisan-15", "5784-Adar II-14", "Sh'vat-15"])("relit et réécrit %s", (key) => {
    expect(formatHebrewKey(parseHebrewKey(key)!)).toBe(key);
  });
  it.each(["15 Nissan 5785", "Nisan-31", "", null])("refuse %s", (key) => expect(parseHebrewKey(key)).toBeNull());
  it("nomme Adar selon l'année", () => {
    expect(monthNames(5784)).toContain("Adar II");
    expect(monthNames(5785)).toContain("Adar");
    expect(monthNames(5785)).not.toContain("Adar II");
  });
});

describe("réglages de la box", () => {
  const site = SITE as SiteConfig;
  it("n'envoie que ce qui change", () => {
    expect(siteChanges(toSiteDraft(site), site)).toEqual({});
    expect(siteChanges({ ...toSiteDraft(site), name: "Autre" }, site)).toEqual({ name: "Autre" });
  });
  it("nouvelle ville : l'allumage voulu part toujours avec", () => {
    // 40 minutes comme avant : sans l'envoyer, le serveur mettrait les 18 minutes de Tel Aviv.
    const draft = { ...toSiteDraft(site), city_id: "tel-aviv", candles: "40", latitude: "32.0853" };
    expect(siteChanges(draft, site)).toEqual({ city_id: "tel-aviv", candle_lighting_offset_min: 40 });
  });
  it("autre lieu : envoie toute la position", () => {
    const draft = { ...toSiteDraft(site), city_id: "custom", latitude: "43.3" };
    expect(siteChanges(draft, site)).toEqual({
      city_id: "custom", latitude: 43.3, longitude: 35.2354, elevation_m: 754, timezone: "Asia/Jerusalem", israel: true, candle_lighting_offset_min: 40,
    });
  });
});

describe("heures de la synagogue", () => {
  const zone = "Asia/Jerusalem"; // été dès le vendredi 26 mars 2027 à 2 h, hiver dès le dimanche 31 octobre 2027 à 2 h
  it.each([
    ["2027-01-05T10:00", "2027-01-05T08:00:00.000Z"],
    ["2027-07-05T10:00", "2027-07-05T07:00:00.000Z"],
    ["2027-03-26T01:59", "2027-03-25T23:59:00.000Z"],
    ["2027-03-26T03:00", "2027-03-26T00:00:00.000Z"],
    ["2027-10-31T00:30", "2027-10-30T21:30:00.000Z"],
    ["2027-10-31T02:30", "2027-10-31T00:30:00.000Z"],
  ])("%s ↔ %s", (local, iso) => {
    expect(fromZonedInput(local, zone)).toBe(iso);
    expect(toZonedInput(iso, zone)).toBe(local);
  });
  it("reporte une heure sautée et prend la première d'une heure double", () => {
    expect(fromZonedInput("2027-03-26T02:30", zone)).toBe("2027-03-26T00:30:00.000Z");
    expect(fromZonedInput("2027-10-31T01:30", zone)).toBe("2027-10-30T22:30:00.000Z");
  });
  it("un champ non modifié garde l'instant exact", () => {
    expect(editedInstant("2027-10-31T01:30", zone, "2027-10-30T23:30:12Z")).toBe("2027-10-30T23:30:12.000Z");
  });
});

describe("erreurs du serveur", () => {
  it.each([
    ["fr", "Un champ n'est pas accepté (Heure d'hiver : heure attendue (HH:MM))"],
    ["en", "A field was not accepted (Winter time)"],
    ["he", "אחד השדות לא התקבל (שעון חורף)"],
  ])("en %s", async (lang, text) => {
    await i18n.changeLanguage(lang);
    expect(new ApiError("invalid_input", 400, "minyanim.winter : heure attendue (HH:MM)").message).toBe(text);
    await i18n.changeLanguage("fr");
  });
  it("laisse des détails sans nom de champ", () => {
    expect(new ApiError("invalid_input", 400, "title: required").message).toContain("(title: required)");
  });
});

describe("réglages changés ailleurs", () => {
  const base = toSiteDraft(SITE as SiteConfig);
  it("reprend le reste sans toucher à la saisie en cours", () => {
    const next = { ...base, name: "Ailleurs", candles: "30" };
    expect(mergeSiteDraft({ ...base, name: "Saisie" }, base, next)).toEqual({ ...next, name: "Saisie" });
  });
  it("le lieu va d'un bloc", () => {
    const next = { ...base, city_id: "paris", latitude: "48.8", timezone: "Europe/Paris" };
    expect(mergeSiteDraft({ ...base, city_id: "custom", latitude: "40" }, base, next)).toMatchObject({ city_id: "custom", latitude: "40", timezone: "Asia/Jerusalem" });
  });
});
