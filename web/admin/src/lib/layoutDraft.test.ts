import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE } from "@/test-server";
import { layoutChanges, layoutProblem, mergeLayoutDraft, moveScreen, overridesOthers, placeInZone, toLayoutDraft, zoneOf, ZONE_CONTENTS, ZONES, type Zones } from "./layoutDraft";

const base = toLayoutDraft(SITE.layout);

it("ne propose que ce que la box accepte", () => {
  const kotlin = readFileSync("../../android/board/src/main/kotlin/com/openluach/board/Layout.kt", "utf8");
  const list = (name: string) => [...kotlin.split(`val ${name} = listOf(`)[1].split(")")[0].matchAll(/NONE|"(\w+)"/g)].map((m) => m[1] ?? "none");
  expect(ZONE_CONTENTS.left).toEqual(list("SIDES"));
  expect(ZONE_CONTENTS.bottom).toEqual(list("BOTTOMS"));
});

describe("zones", () => {
  it("échange les deux côtés, ou libère l'autre zone si elle n'accepte pas l'échange", () => {
    const z: Zones = { left: "shabbat", right: "weekday", bottom: "day_times" };
    expect(placeInZone(z, "left", "weekday")).toEqual({ left: "weekday", right: "shabbat", bottom: "day_times" });
    expect(placeInZone(z, "left", "day_times")).toEqual({ left: "day_times", right: "weekday", bottom: "none" });
    expect(placeInZone(z, "left", "none")).toEqual({ ...z, left: "none" });
  });

  it("aucun choix ne donne un doublon ni un contenu refusé", () => {
    for (const left of ZONE_CONTENTS.left) for (const right of ZONE_CONTENTS.right) for (const bottom of ZONE_CONTENTS.bottom) {
      const start = { left, right, bottom };
      if (ZONES.some((z) => zoneOf(start, start[z], z))) continue;
      for (const zone of ZONES) for (const content of ZONE_CONTENTS[zone]) {
        const next = placeInZone(start, zone, content);
        expect(next[zone]).toBe(content);
        for (const z of ZONES) {
          expect(zoneOf(next, next[z], z)).toBeUndefined();
          expect(ZONE_CONTENTS[z] as string[]).toContain(next[z]);
        }
      }
    }
  });
});

describe("reprise des changements faits ailleurs", () => {
  it("garde l'ordre d'ici et la durée de là-bas", () => {
    const here = { ...base, screens: moveScreen(base.screens, "sponsors", -1) };
    const there = { ...base, mode: "full" as const, screens: base.screens.map((s) => (s.type === "events" ? { ...s, seconds: "30" } : s)) };
    const merged = mergeLayoutDraft(here, base, there);
    expect(merged.mode).toBe("full");
    expect(merged.screens.map((s) => s.type).slice(-2)).toEqual(["sponsors", "halakha"]);
    expect(merged.screens.find((s) => s.type === "events")!.seconds).toBe("30");
  });

  it("deux changements de zone incompatibles : le choix d'ici, et le reste comme là-bas", () => {
    const here = { ...base, left: "memorials" as const };
    expect(mergeLayoutDraft(here, base, { ...base, right: "announcements" })).toMatchObject({ left: "memorials", right: "announcements" });
    expect(mergeLayoutDraft(here, base, { ...base, right: "memorials", bottom: "holy_times" }))
      .toMatchObject({ left: "memorials", right: "shabbat", bottom: "holy_times" });
  });
});

it("signale un changement fait ailleurs seulement s'il est perdu", () => {
  const seconds = (type: string, value: string) => base.screens.map((s) => (s.type === type ? { ...s, seconds: value } : s));
  const lost = (here: object, there: object) => {
    const next = { ...base, ...there };
    return overridesOthers(base, next, mergeLayoutDraft({ ...base, ...here }, base, next));
  };
  expect(lost({ mode: "full" }, { countdown: false })).toBe(false);
  expect(lost({ mode: "full" }, { mode: "full" })).toBe(false);
  expect(lost({ next_service: false }, { countdown: false })).toBe(false);
  expect(mergeLayoutDraft({ ...base, next_service: false }, base, { ...base, countdown: false })).toMatchObject({ next_service: false, countdown: false });
  expect(mergeLayoutDraft(base, base, { ...base, next_service: false }).next_service).toBe(false);
  expect(lost({ mode: "full" }, { mode: "mixed" })).toBe(true);
  expect(lost({ left: "memorials" }, { right: "memorials" })).toBe(true);
  expect(lost({ screens: seconds("events", "20") }, { screens: seconds("halakha", "30") })).toBe(false);
  expect(lost({ screens: seconds("events", "20") }, { screens: seconds("events", "30") })).toBe(true);
  expect(lost({ screens: moveScreen(base.screens, "events", 1) }, { screens: moveScreen(base.screens, "shabbat", 1) })).toBe(true);
});

it("refuse une rotation vide et une durée hors limites", () => {
  const set = (change: object) => ({ ...base, screens: base.screens.map((s, i) => (i === 0 ? { ...s, ...change } : s)) });
  expect(layoutProblem(base)).toBeNull();
  expect(layoutProblem({ ...base, screens: base.screens.map((s) => ({ ...s, on: false })) })).toBe("need_one");
  for (const seconds of ["", " ", "4", "121", "12.5"]) expect(layoutProblem(set({ seconds }))).toBe("bad_seconds");
  for (const seconds of ["5", "120"]) expect(layoutProblem(set({ seconds }))).toBeNull();
});

it("n'envoie que ce qui a changé", () => {
  expect(layoutChanges(base, SITE.layout)).toEqual({});
  expect(layoutChanges({ ...base, next_service: false }, SITE.layout)).toEqual({ next_service: false });
  expect(layoutChanges({ ...base, left: "none" }, SITE.layout)).toEqual({ left: "none", right: "weekday", bottom: "day_times" });
});
