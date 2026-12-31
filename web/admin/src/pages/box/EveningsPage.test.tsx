import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import { BOX, SITE, fakeServer } from "@/test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

const START = {
  omer: { on: true, offset_min: 0, hold_min: 30, full: true, blessing: true, baomer: false },
  chanukah: { on: true, offset_min: 0, hold_min: 30, full: true, blessing: true, shel: false, from: "sunset" },
};

async function openPage(tonight: object[] | "panne" = [], more: Partial<typeof SITE> = {}) {
  const state = { evenings: structuredClone(START) };
  const site = () => ({ ...SITE, ...more, evenings: state.evenings });
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/site": () => [200, site()],
    "GET /api/display/data": tonight === "panne" ? [500, { error: "internal_error" }] : [200, { evenings: tonight }],
    "PATCH /api/admin/site": (b) => {
      state.evenings = { omer: { ...state.evenings.omer, ...b.evenings.omer }, chanukah: { ...state.evenings.chanukah, ...b.evenings.chanukah } };
      return [200, site()];
    },
  });
  window.history.replaceState(null, "", "/admin/evenings");
  render(<App />);
  await screen.findByTestId("evenings-form");
  return { state, patches: () => server.calls.filter((c) => c.method === "PATCH").map((c) => c.body) };
}
const el = (id: string) => screen.getByTestId(`evening-${id}`);
const type = (id: string, value: string) => fireEvent.change(el(id), { target: { value } });
const save = () => screen.getByTestId("evenings-save");

it("résume les réglages en phrases, sans heure hors saison", async () => {
  await openPage();
  expect(screen.getByText(/se décident avec votre rav/)).toBeInTheDocument();
  expect(screen.queryByTestId("evenings-frozen")).toBeNull();
  expect(el("summary-omer")).toHaveTextContent(/^Apparaît à la nuit, reste seul à l'écran pendant 30 min, puis passe avec les autres écrans jusqu'à minuit\.$/);
  expect(el("summary-chanukah")).toHaveTextContent("Apparaît au coucher du soleil,");
  expect(el("friday")).toHaveTextContent("30 min avant l'allumage");
  expect(el("saturday")).toBeInTheDocument();
  expect(screen.queryByTestId("evening-tonight-omer")).toBeNull();

  type("omer-offset_min", "20");
  type("omer-hold_min", "0");
  expect(el("summary-omer")).toHaveTextContent(/^Apparaît 20 min après la nuit et passe avec les autres écrans jusqu'à minuit\.$/);
  type("chanukah-from", "nightfall");
  type("chanukah-hold_min", "5");
  fireEvent.click(el("chanukah-full"));
  expect(el("summary-chanukah")).toHaveTextContent("Apparaît à la nuit, reste seul au centre pendant 5 min");
  expect(el("friday")).toHaveTextContent("15 min avant l'allumage"); // jamais moins, comme sur la box
  expect(screen.queryByTestId("evening-saturday")).toBeNull();
  fireEvent.click(el("chanukah-on"));
  expect(el("chanukah-off")).toBeInTheDocument();
});

it("n'envoie que ce qui a changé, et garde un changement fait ailleurs", async () => {
  const { state, patches } = await openPage();
  expect(save()).toBeDisabled();
  type("omer-baomer", "yes");
  type("chanukah-from", "nightfall");
  type("chanukah-shel", "yes");
  type("chanukah-offset_min", "10");
  type("omer-hold_min", "45");
  type("omer-hold_min", "30"); // comme avant : plus un changement
  state.evenings.omer.offset_min = 7;
  fireEvent.click(save());
  expect(await screen.findByTestId("evenings-saved")).toBeInTheDocument();
  expect(patches()).toEqual([{ evenings: { omer: { baomer: true }, chanukah: { from: "nightfall", shel: true, offset_min: 10 } } }]);
  expect(el("omer-offset_min")).toHaveValue(7);
  expect(save()).toBeDisabled();
});

it("refuse les minutes hors bornes, et ne propose le texte de la bénédiction que si elle est affichée", async () => {
  await openPage();
  for (const [id, bad] of [["omer-offset_min", "121"], ["omer-hold_min", "181"], ["chanukah-hold_min", ""], ["chanukah-offset_min", "-1"]]) {
    type(id, bad);
    expect(save()).toBeDisabled();
    type(id, "0");
  }
  expect(save()).toBeEnabled();
  fireEvent.click(el("chanukah-blessing"));
  expect(screen.queryByTestId("evening-chanukah-shel")).toBeNull();
  fireEvent.click(el("omer-blessing"));
  expect(el("omer-baomer")).toBeInTheDocument(); // le compte lui-même change
});

it("donne l'heure de ce soir d'après la box, tant que rien n'est changé ici", async () => {
  await openPage([{ key: "omer", count: 12, starts_at: "2026-12-31T17:40:00Z", ends_at: "2026-12-31T22:00:00Z" }], { shabbat_mode: "static_frozen" });
  expect(screen.getByTestId("evenings-frozen")).toBeInTheDocument();
  expect(await screen.findByTestId("evening-tonight-omer")).toHaveTextContent("Ce soir, jour 12 du Omer : de 19:40 à 00:00.");
  type("omer-offset_min", "20");
  await waitFor(() => expect(screen.queryByTestId("evening-tonight-omer")).toBeNull());
});

it("marche sans l'heure de ce soir", async () => {
  await openPage("panne");
  expect(el("summary-omer")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a les mêmes textes dans les trois langues", () => {
  const [fr, he, en] = ["fr", "he", "en"].map((l) => Object.keys(i18n.getResource(l, i18n.options.defaultNS as string, "evenings")).sort());
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
});
