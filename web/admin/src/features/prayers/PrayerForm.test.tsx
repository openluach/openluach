import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/lib/i18n";
import * as site from "@/lib/site";
import { PrayerForm } from "./PrayerForm";
import { chooseDay, chooseName, heldOnEve, toDraft, toInput, usesMore } from "./draft";
import { DAY_CODES, presetsOf } from "./dayTypes";
import type { Prayer, PrayerInput } from "./usePrayers";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

const BLANK: PrayerInput = {
  day_code: 1, service: "מנחה", is_class: false, minyanim: [{ kind: "fixed", winter: "13:15", summer: "13:15" }],
  rounding: "none", reference_day: null, reference_week: null, valid_from: null, valid_to: null, hebrew_from: null, hebrew_to: null, rosh_chodesh_only: false,
  eve: null, weekdays: null, period: null, teacher: "", description: "", length_min: null, days_before: null, hidden: false,
};
const RICH: PrayerInput[] = [
  {
    ...BLANK, is_class: true, rounding: "down", reference_day: 0, valid_from: "2027-04-01", valid_to: "2027-10-01", rosh_chodesh_only: true,
    minyanim: [
      { kind: "fixed", winter: "13:15", summer: "13:45" }, { kind: "relative", anchor: "sunset", offset_min: -20 },
      { kind: "relative", anchor: "last_candle_lighting", offset_min: 5 }, { kind: "relative", anchor: "shma_mga", offset_min: 0 },
    ],
    weekdays: [0, 2], period: "selichot_ashkenazi", teacher: "Rav Untel", description: "Salle du haut", length_min: 45, hidden: true,
  },
  { ...BLANK, day_code: 17, service: "Nom à nous", reference_week: "latest", weekdays: [6], eve: false, days_before: 3 },
  { ...BLANK, day_code: 13, service: "ערבית חג", eve: false, minyanim: [{ kind: "none" }] }, // contre l'habitude : gardé
  { ...BLANK, day_code: 2, service: "מנחה שבת", eve: false, reference_day: 5 }, // Chabbat, d'après le vendredi
  { ...BLANK, service: "ימי הסליחות", hebrew_from: "Elul-1", hebrew_to: "Tishrei-9" },
  { ...BLANK, day_code: 99, service: "Inconnu", eve: true, minyanim: [{ kind: "fixed", winter: "08:00", summer: "09:00" }] },
];
const stored = (p: Partial<Prayer>): Prayer => ({ ...BLANK, ...p, id: 9, sort_order: 4, created_at: "2027-01-01T00:00:00Z" });
/** Tel que l'ancienne version l'a écrit, sans les nouveaux champs. */
function old(p: Partial<Prayer>): Prayer {
  const { eve: _e, weekdays: _w, period: _p, reference_week: _r, description: _d, teacher: _t, length_min: _l, days_before: _b, hidden: _h, hebrew_from: _hf, hebrew_to: _ht, ...rest } = stored(p);
  return rest;
}

function open(initial: Prayer | null = null, dayCode?: number, isClass?: boolean) {
  const onSubmit = vi.fn(async (_: PrayerInput) => {});
  const onClose = vi.fn();
  render(<PrayerForm open initial={initial} dayCode={dayCode} isClass={isClass} onClose={onClose} onSubmit={onSubmit} />);
  const send = async () => {
    fireEvent.click(screen.getByTestId("pr-save"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    return onSubmit.mock.calls.at(-1)![0];
  };
  return { onSubmit, onClose, send };
}
const el = (id: string) => screen.getByTestId(`pr-${id}`);
const choose = (id: string, value: string) => fireEvent.change(el(id), { target: { value } });
const options = (id: string) => [...(el(id) as HTMLSelectElement).options].map((o) => o.value);

describe("ne rien perdre", () => {
  it.each(RICH.map((r) => [r.service, r] as const))("ouvrir et enregistrer « %s » renvoie la même chose", async (_, input) => {
    const { send } = open(stored(input));
    expect(await send()).toStrictEqual(input);
  });

  it("lit un ancien enregistrement et dit la veille comme la box la devinait", () => {
    expect(toInput(toDraft(old({})))).toStrictEqual(BLANK);
    for (const [day_code, service, reference_day, eve] of [
      [2, "קבלת שבת", 5, true], [2, "מנחה", 5, true], [2, "שחרית", 6, false], [13, "ערבית חג", null, true], [13, "שחרית חג", null, false],
    ] as const) {
      expect(toInput(toDraft(old({ day_code, service, reference_day })))).toStrictEqual({ ...BLANK, day_code, service, eve });
    }
  });

  it("exige une nouvelle heure si l'ancienne est illisible", async () => {
    const { onSubmit, send } = open(stored({ minyanim: [{ kind: "fixed", winter: "25:70", summer: "08:30 PM" }] }));
    expect(screen.getAllByTestId("old-time").map((e) => e.querySelector("bdi")?.textContent)).toEqual(["25:70", "08:30 PM"]);
    fireEvent.submit(el("time-0").closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    choose("time-0-winter", "18:00");
    choose("time-0-summer", "20:30");
    expect((await send()).minyanim).toEqual([{ kind: "fixed", winter: "18:00", summer: "20:30" }]);
  });
});

describe("jour et nom", () => {
  it("un office simple : jour, nom, heure", async () => {
    const { send, onSubmit } = open();
    fireEvent.click(el("save"));
    expect(onSubmit).not.toHaveBeenCalled(); // rien de choisi
    expect(el("more")).not.toHaveAttribute("open");
    choose("name", "מנחה");
    choose("time-0-winter", "13:15");
    expect(screen.queryByTestId("pr-eve")).toBeNull();
    expect(await send()).toStrictEqual(BLANK);
  });

  it("chaque nom prêt dit la veille, comme la box l'aurait deviné", () => {
    for (const code of DAY_CODES) for (const p of presetsOf(code)) {
      const input = toInput(chooseName(chooseDay(toDraft(null), code), p.name));
      expect(input.eve, `${code} ${p.name}`).toBe(code === 1 ? null : p.eve);
      // Ces noms-là, la box ne les devine pas ; le formulaire, lui, le dit.
      if (code !== 1 && !["ערבית של שבת", "ערבית הושענא רבא"].includes(p.name)) expect(heldOnEve(old({ day_code: code, service: p.name })), `${code} ${p.name}`).toBe(p.eve);
    }
  });

  it("un nom prêt remplit ses conditions, et les reprend quand on en change", async () => {
    const { send } = open();
    choose("time-0-winter", "06:30");
    choose("name", "שחרית שני וחמישי");
    expect(el("more")).toHaveAttribute("open");
    expect([el("weekday-1"), el("weekday-4")].every((e) => (e as HTMLInputElement).checked)).toBe(true);
    choose("name", "שחרית ראש חודש");
    expect(el("weekday-1")).not.toBeChecked();
    expect(el("rosh")).toBeChecked();
    choose("name", "שחרית עשרת ימי תשובה");
    expect(await send()).toStrictEqual({ ...BLANK, service: "שחרית עשרת ימי תשובה", period: "ten_days", minyanim: [{ kind: "fixed", winter: "06:30", summer: "06:30" }] });
  });

  it("ne touche pas aux jours choisis à la main", () => {
    const draft = toDraft(stored({ service: "שחרית", weekdays: [2] }));
    expect(chooseName(draft, "מנחה").weekdays).toEqual([2]);
  });

  it("les conditions des noms prêts", () => {
    const filled = (code: number, name: string) => {
      const { weekdays, period, rosh_chodesh_only } = toInput(chooseName(toDraft(null, code), name));
      return [weekdays, period, rosh_chodesh_only];
    };
    expect(filled(1, "שחרית")).toEqual([null, null, false]);
    expect(filled(1, "שחרית שני וחמישי")).toEqual([[1, 4], null, false]);
    expect(filled(1, "שחרית יום שישי")).toEqual([[5], null, false]);
    expect(filled(1, "שחרית יום ראשון")).toEqual([[0], null, false]);
    expect(filled(1, "שחרית ראש חודש")).toEqual([null, null, true]);
    expect(filled(1, "שחרית עשרת ימי תשובה")).toEqual([null, "ten_days", false]);
    expect(filled(9, "שחרית ראש חודש")).toEqual([null, null, true]);
    const changed = chooseName(chooseName(toDraft(null), "שחרית עשרת ימי תשובה"), "מנחה");
    expect(toInput(changed).period).toBeNull();
  });

  it("changer de jour garde la veille choisie à la main", () => {
    const eve = (p: Partial<Prayer>, ...days: number[]) => toInput(days.reduce(chooseDay, toDraft(stored(p)))).eve;
    expect(eve({ day_code: 13, service: "À nous", eve: true }, 15)).toBe(true);
    expect(eve({ day_code: 13, service: "À nous", eve: true }, 1, 13)).toBe(true);
    expect(eve({ day_code: 13, service: "Cours", is_class: true, eve: true }, 16)).toBe(true);
    expect(eve({ day_code: 13, service: "ערבית חג", eve: false }, 15)).toBe(false);
    expect(eve({ day_code: 1, service: "Kabbalat Chabbat" }, 2)).toBe(true); // jamais dit : deviné
  });

  it("« Autre nom » part du nom prêt et garde ses réglages, puis un autre nom prêt les reprend", async () => {
    const { send } = open();
    choose("time-0-winter", "06:30");
    choose("name", "שחרית שני וחמישי");
    choose("name", "*");
    expect(el("service")).toHaveValue("שחרית שני וחמישי");
    choose("service", "שחרית ב׳ וה׳");
    expect(await send()).toMatchObject({ service: "שחרית ב׳ וה׳", weekdays: [1, 4] });
    choose("name", "שחרית");
    expect((await send()).weekdays).toBeNull();
    expect(toInput(chooseName(chooseName(toDraft(null, 2), "ערבית של שבת"), null)).eve).toBe(true);
  });

  it("« Chabbat précédent » ne suit pas hors de la semaine", () => {
    const d = toDraft(stored({ minyanim: [{ kind: "relative", anchor: "last_candle_lighting", offset_min: 0 }], reference_day: 3 }));
    expect(toInput(chooseDay(d, 9))).toMatchObject({ reference_day: 3, minyanim: [{ anchor: "last_candle_lighting" }] });
    expect(toInput(chooseDay(d, 2))).toMatchObject({ reference_day: null, minyanim: [{ anchor: "candle_lighting" }] });
  });

  it("סליחות demande la période", async () => {
    const { send, onSubmit } = open();
    choose("time-0-winter", "05:30");
    choose("name", "סליחות");
    fireEvent.submit(el("time-0").closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    choose("ask", "selichot_sephardi");
    expect(el("period")).toHaveValue("selichot_sephardi");
    expect((await send()).period).toBe("selichot_sephardi");
  });

  it("un nom libre garde ce qu'on tape, même s'il ressemble à un nom prêt", async () => {
    const { send } = open(null, 2);
    choose("name", "*");
    choose("service", "מוסף");
    expect(el("service")).toHaveValue("מוסף");
    choose("service", " Kabbalat Chabbat ");
    expect(el("eve")).toBeChecked(); // deviné
    fireEvent.click(el("eve"));
    choose("time-0-winter", "19:00");
    expect(await send()).toMatchObject({ day_code: 2, service: "Kabbalat Chabbat", eve: false });
  });

  it("changer de jour : garde un nom commun, redemande les autres", async () => {
    open(null, 2);
    choose("name", "קבלת שבת");
    choose("day", "14");
    expect(el("name")).toHaveValue("");
    choose("name", "מנחה");
    choose("day", "9");
    expect(el("name")).toHaveValue("מנחה");
    expect(el("eve")).not.toBeChecked();
  });

  it("dit brièvement ce que fait un jour particulier", () => {
    open();
    expect(screen.queryByTestId("pr-day-note")).toBeNull();
    choose("day", "18");
    expect(el("day-note")).toHaveTextContent("Remplace");
    choose("day", "11");
    expect(el("day-note")).toHaveTextContent("seuls les offices de la fête");
    choose("name", "תקיעת שופר");
    expect(el("shofar")).toBeInTheDocument();
  });

  it("n'annonce pas de remplacement pour un cours", () => {
    open(null, 18, true);
    expect(screen.queryByTestId("pr-day-note")).toBeNull();
  });

  it("cache les jours d'ailleurs, sauf celui de l'office", () => {
    vi.spyOn(site, "useBoardInIsrael").mockReturnValue(true);
    open(stored({ day_code: 29, service: "שחרית חג" }));
    expect(options("day")).toContain("29");
    expect(options("day")).not.toContain("27");
    expect(options("day")).toContain("15");
  });
});

describe("horaires", () => {
  it("« sans heure » est le seul horaire", async () => {
    const { send } = open();
    choose("name", "ערבית");
    choose("time-0-kind", "none");
    expect(screen.queryByTestId("pr-add")).toBeNull();
    choose("time-0-kind", "fixed");
    fireEvent.click(el("add"));
    expect(options("time-1-kind")).toEqual(["fixed", "relative"]);
    fireEvent.click(el("time-1-remove"));
    choose("time-0-kind", "none");
    expect((await send()).minyanim).toEqual([{ kind: "none" }]);
  });

  it("heure d'été : semaine et Chabbat seulement ; vingt horaires au plus", () => {
    open();
    expect(el("time-0-seasonal")).toBeInTheDocument();
    choose("day", "13");
    expect(screen.queryByTestId("pr-time-0-seasonal")).toBeNull();
    for (let i = 1; i < 20; i++) fireEvent.click(el("add"));
    expect(el("time-19")).toBeInTheDocument();
    expect(screen.queryByTestId("pr-add")).toBeNull();
  });

  it("le repère porte le nom du jour", () => {
    open(null, 2);
    choose("time-0-kind", "relative");
    const label = () => within(el("time-0-anchor")).getAllByRole("option").find((o) => (o as HTMLOptionElement).value === "nightfall");
    expect(label()).toHaveTextContent("Sortie de Chabbat");
    choose("day", "13");
    expect(label()).toHaveTextContent("Sortie de la fête");
  });

  it("jour de référence ou semaine, jamais les deux ; rien hors des jours concernés", async () => {
    const { send } = open();
    choose("name", "מנחה");
    choose("time-0-kind", "relative");
    choose("ref", "5");
    expect(await send()).toMatchObject({ reference_day: 5, reference_week: null });
    choose("ref", "earliest");
    expect(await send()).toMatchObject({ reference_day: null, reference_week: "earliest" });
    fireEvent.click(el("weekday-3"));
    choose("day", "18");
    expect(screen.queryByTestId("pr-ref")).toBeNull();
    expect(screen.queryByTestId("pr-weekday-3")).toBeNull();
    choose("before", "2");
    expect(await send()).toMatchObject({ reference_day: null, reference_week: null, weekdays: null, days_before: 2 });
    choose("day", "1");
    expect(screen.queryByTestId("pr-before")).toBeNull();
    expect((await send()).days_before).toBeNull();
  });
});

it("« Plus de réglages » s'ouvre seulement si un réglage visible sert", () => {
  const used = (p: Partial<Prayer>) => usesMore(toDraft(stored(p)));
  const relative: Prayer["minyanim"] = [{ kind: "relative", anchor: "sunset", offset_min: 0 }];
  for (const p of [
    { length_min: 30 }, { hidden: true }, { description: "x" }, { weekdays: [1] }, { period: "ten_days" }, { rosh_chodesh_only: true }, { valid_from: "2027-01-01" }, { hebrew_from: "Elul-1", hebrew_to: "Elul-29" },
    { minyanim: relative, rounding: "up" }, { minyanim: relative, reference_week: "latest" }, { day_code: 13, days_before: 2 },
  ] satisfies Partial<Prayer>[]) expect(used(p), JSON.stringify(p)).toBe(true);
  for (const p of [{}, { rounding: "closest" }, { reference_day: 2 }, { day_code: 13, weekdays: [1] }] satisfies Partial<Prayer>[]) expect(used(p), JSON.stringify(p)).toBe(false);
  open(stored({ length_min: 30 }));
  expect(el("more")).toHaveAttribute("open");
});

it("un réglage remis à zéro reste là pour changer d'avis", () => {
  open(stored({ day_code: 2, service: "מנחה שבת", eve: false, reference_day: 5, period: "ten_days", rosh_chodesh_only: true, minyanim: [{ kind: "relative", anchor: "sunset", offset_min: 0 }] }));
  choose("ref", "");
  choose("ref", "5");
  choose("period", "all");
  choose("period", "ten_days");
  expect(el("ref")).toHaveValue("5");
  expect(el("period")).toHaveValue("ten_days");
});

it("deux dates à l'envers : on le dit et on montre les dates", async () => {
  const { onSubmit } = open(stored({}));
  choose("from", "2027-05-02");
  choose("to", "2027-05-01");
  expect(el("more")).not.toHaveAttribute("open");
  fireEvent.click(el("save"));
  expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("errors.end_before_start"));
  expect(el("more")).toHaveAttribute("open");
  expect(onSubmit).not.toHaveBeenCalled();
});

it("un réglage replié refusé se montre", () => {
  open(stored({ length_min: 30 }));
  const more = el("more") as HTMLDetailsElement;
  more.open = false;
  fireEvent(more, new Event("toggle"));
  choose("length", "900");
  fireEvent.click(el("save"));
  expect(more).toHaveAttribute("open");
});

it("garde le formulaire ouvert et montre le refus du serveur", async () => {
  const onClose = vi.fn();
  render(<PrayerForm open initial={stored({})} onClose={onClose} onSubmit={async () => { throw new Error("refusé"); }} />);
  fireEvent.click(el("save"));
  expect(await screen.findByText("refusé")).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

it("période hébraïque à la place des dates civiles", async () => {
  const { send, onSubmit } = open(stored({ valid_from: "2027-05-01", valid_to: "2027-06-01" }));
  choose("dates", "hebrew");
  fireEvent.click(el("save"));
  expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("errors.date_required"));
  expect(onSubmit).not.toHaveBeenCalled();
  choose("heb-from-month", "Elul");
  choose("heb-from-day", "1");
  choose("heb-to-month", "Tishrei");
  expect(await send()).toMatchObject({ valid_from: null, valid_to: null, hebrew_from: "Elul-1", hebrew_to: "Tishrei-1" });
  choose("dates", "civil");
  expect(await send()).toMatchObject({ valid_from: "2027-05-01", valid_to: "2027-06-01", hebrew_from: null, hebrew_to: null });
});

describe("cours", () => {
  it("rav, jours, lieu et durée sans ouvrir « Plus de réglages »", async () => {
    const { send } = open(null, undefined, true);
    expect(screen.queryByTestId("pr-class")).toBeNull();
    choose("service", "דף יומי");
    choose("teacher", " Rav Untel ");
    fireEvent.click(el("weekday-2"));
    choose("time-0-winter", "20:30");
    choose("description", "Salle du haut");
    choose("length", "45");
    expect(el("more")).not.toHaveAttribute("open");
    expect(within(el("more")).queryByTestId("pr-weekday-2")).toBeNull();
    expect(await send()).toStrictEqual({
      ...BLANK, service: "דף יומי", is_class: true, teacher: "Rav Untel", weekdays: [2], description: "Salle du haut", length_min: 45,
      minyanim: [{ kind: "fixed", winter: "20:30", summer: "20:30" }],
    });
  });

  it("un office n'a pas de rav ; changer un cours en office prévient et garde le nom", async () => {
    const { send } = open(stored({ is_class: true, teacher: "Rav Untel", weekdays: [2] }));
    expect(screen.queryByTestId("pr-moves")).toBeNull();
    choose("class", "prayer");
    expect(el("moves")).toHaveTextContent("Offices");
    expect(el("teacher")).toHaveValue("Rav Untel");
    expect(el("more")).toHaveAttribute("open"); // les jours cochés y sont passés
    expect(await send()).toMatchObject({ is_class: false, teacher: "Rav Untel" });
  });

  it("le formulaire d'un office ne montre pas le rav", () => {
    open();
    expect(screen.queryByTestId("pr-teacher")).toBeNull();
  });
});
