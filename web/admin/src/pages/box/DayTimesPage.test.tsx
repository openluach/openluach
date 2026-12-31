import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import { BOX, SITE, fakeServer } from "@/test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

const DAILY = ["alot_90", "alot_72_min", "alot_hashachar_72", "misheyakir", "sunrise", "sof_zman_shma_mga", "sof_zman_shma_gra", "sof_zman_tfila_mga", "sof_zman_tfila_gra", "chatzot", "mincha_gedola", "mincha_ketana", "plag_mincha", "sunset", "tset_3_stars"];
const KEYS = [...DAILY, "fast_ends", "nouveau"];
const USUAL = ["sunrise", "sunset", "fast_ends"];

async function openPage(day_times: string[], layout: Partial<typeof SITE.layout> = {}) {
  const state = { site: { ...SITE, layout: { ...SITE.layout, ...layout }, day_times } };
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/site": () => [200, state.site],
    "GET /api/admin/day-times": () => [200, { items: KEYS.map((key) => ({
      key, labels: { he: `ל ${key}`, fr: `court ${key}`, en: `short ${key}` }, on: state.site.day_times.includes(key),
      by_default: USUAL.includes(key), only_some_days: key === "fast_ends", today: key === "fast_ends" ? null : "2026-12-31T04:38:00Z",
    })) }],
    "PATCH /api/admin/site": (b) => { state.site = { ...state.site, ...b }; return [200, state.site]; },
  });
  window.history.replaceState(null, "", "/admin/day-times");
  render(<App />);
  await screen.findByTestId("day-times-form");
  return { state, patches: () => server.calls.filter((c) => c.method === "PATCH").map((c) => c.body) };
}
const row = (key: string) => screen.getByTestId(`day-time-${key}`);
const box = (key: string) => within(row(key)).getByRole("checkbox");
const save = () => fireEvent.click(screen.getByTestId("day-times-save"));

it("montre le nom complet, le libellé du tableau, l'heure de la synagogue et les horaires de certains jours", async () => {
  await openPage(["sunrise"]);
  expect(row("sof_zman_shma_mga")).toHaveTextContent("Fin du Chema, avis du Maguen Avraham");
  expect(row("sunrise")).toHaveTextContent("ל sunrise");
  expect(row("sunrise")).toHaveTextContent("06:38");
  expect(row("fast_ends")).toHaveTextContent("Certains jours seulement");
  expect(row("fast_ends")).toHaveTextContent("pas aujourd'hui");
  expect(within(screen.getByTestId("day-times-others")).getByTestId("day-time-nouveau")).toHaveTextContent("court nouveau");
});

it("enregistre sans effacer un choix fait ailleurs entre-temps", async () => {
  const { state, patches } = await openPage(["sunrise", "sunset"]);
  expect(screen.getByTestId("day-times-save")).toBeDisabled();
  fireEvent.click(box("chatzot"));
  fireEvent.click(box("sunset"));
  state.site = { ...state.site, day_times: ["sunrise", "sunset", "misheyakir"] };
  save();
  expect(await screen.findByTestId("day-times-saved")).toBeInTheDocument();
  expect(patches()).toEqual([{ day_times: ["misheyakir", "sunrise", "chatzot"] }]);
  expect(box("misheyakir")).toBeChecked();
  expect(box("sunset")).not.toBeChecked();
  expect(screen.queryByTestId("day-times-dirty")).toBeNull();
});

it("exige un horaire, et revient au choix habituel", async () => {
  const { patches } = await openPage(["chatzot"]);
  fireEvent.click(box("chatzot"));
  expect(screen.getByTestId("day-times-none")).toBeInTheDocument();
  expect(screen.getByTestId("day-times-save")).toBeDisabled();
  fireEvent.click(screen.getByTestId("day-times-usual"));
  expect(screen.getByTestId("day-times-usual")).toBeDisabled();
  save();
  await waitFor(() => expect(patches()).toEqual([{ day_times: USUAL }]));
});

it("n'enregistre rien si tout a été retiré, ici et ailleurs", async () => {
  const { state, patches } = await openPage(["sunrise", "sunset"]);
  fireEvent.click(box("sunrise"));
  state.site = { ...state.site, day_times: ["sunrise"] };
  save();
  expect(await screen.findByTestId("day-times-error")).toHaveTextContent("Gardez au moins un horaire");
  expect(patches()).toEqual([]);
});

it("prévient au-delà de dix horaires dans la bande du bas, sans bloquer", async () => {
  // 13 horaires, dont lever, coucher et étoiles affichés en grand ailleurs : dix dans la bande.
  await openPage([...DAILY.slice(2), "fast_ends"]);
  expect(screen.queryByTestId("day-times-paged")).toBeNull();
  fireEvent.click(box("alot_90"));
  expect(screen.getByTestId("day-times-paged")).toBeInTheDocument();
  expect(screen.getByTestId("day-times-save")).toBeEnabled();
});

const off = SITE.layout.screens.map((s) => ({ ...s, on: s.type !== "day_times" }));
it.each([
  ["bande du bas", { screens: off }, false],
  ["nulle part", { screens: off, bottom: "none" as const }, true],
  ["bande inutilisée en plein écran", { screens: off, mode: "full" as const }, true],
  ["rotation", { bottom: "none" as const }, false],
])("%s : avertit si la liste n'est pas affichée", async (_, layout, warns) => {
  await openPage(["sunrise"], layout);
  expect(screen.queryByTestId("day-times-unseen") !== null).toBe(warns);
});

it("a les mêmes textes dans les trois langues", () => {
  const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  const [fr, he, en] = ["fr", "he", "en"].map((l) => keys(i18n.getResource(l, i18n.options.defaultNS as string, "day_times")).sort());
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
});
