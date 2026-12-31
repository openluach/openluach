import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import { BOX, SITE, fakeServer } from "@/test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

const START = {
  netz: { on: true, start_min: 10, hold_min: 5, after_min: 2, full: true, visible: false },
  shma: { on: true, start_min: 10, hold_min: 5, after_min: 4, full: true, mga: true, gra: false },
};
const TIMES: Record<string, string | null> = {
  sunrise: "2026-12-31T04:39:00Z", sunrise_visible: "2026-12-31T04:35:00Z", sof_zman_shma_mga: "2026-12-31T06:36:00Z", sof_zman_shma_gra: null,
};

async function openPage() {
  const state = { countdowns: structuredClone(START) };
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/site": () => [200, { ...SITE, countdowns: state.countdowns }],
    "GET /api/admin/day-times": [200, { items: Object.entries(TIMES).map(([key, today]) => ({ key, today, labels: { he: key, fr: key, en: key }, on: true, by_default: true, only_some_days: false })) }],
    "PATCH /api/admin/site": (b) => {
      state.countdowns = { netz: { ...state.countdowns.netz, ...b.countdowns.netz }, shma: { ...state.countdowns.shma, ...b.countdowns.shma } };
      return [200, { ...SITE, countdowns: state.countdowns }];
    },
  });
  window.history.replaceState(null, "", "/admin/countdowns");
  render(<App />);
  await screen.findByTestId("countdown-summary-sunrise");
  return { state, patches: () => server.calls.filter((c) => c.method === "PATCH").map((c) => c.body) };
}
const el = (id: string) => screen.getByTestId(`countdown-${id}`);
const type = (id: string, value: string) => fireEvent.change(el(id), { target: { value } });
const save = () => screen.getByTestId("countdowns-save");

it("résume en une phrase, à l'heure de la synagogue, et suit la saisie", async () => {
  await openPage();
  expect(el("summary-sof_zman_shma_mga")).toHaveTextContent("Apparaît à 08:26, reste seul à l'écran dès 08:31, disparaît à 08:40.");
  type("netz-start_min", "20");
  fireEvent.click(el("netz-full"));
  fireEvent.click(el("netz-visible"));
  expect(el("summary-sunrise_visible")).toHaveTextContent("Apparaît à 06:15, reste seul au centre dès 06:30, disparaît à 06:37.");
  type("netz-hold_min", "0");
  type("netz-after_min", "0");
  expect(el("summary-sunrise_visible")).toHaveTextContent("Apparaît à 06:15, disparaît à 06:35.");
  fireEvent.click(el("shma-gra"));
  expect(el("summary-sof_zman_shma_gra")).toHaveTextContent("n'existe pas aujourd'hui");
  fireEvent.click(el("netz-on"));
  expect(el("netz-off")).toBeInTheDocument();
});

it("n'envoie que ce qui a changé, et garde un changement fait ailleurs", async () => {
  const { state, patches } = await openPage();
  expect(save()).toBeDisabled();
  type("shma-after_min", "6");
  fireEvent.click(el("shma-gra"));
  type("netz-start_min", "12");
  type("netz-start_min", "10"); // comme avant : plus un changement
  state.countdowns.netz.after_min = 9;
  fireEvent.click(save());
  expect(await screen.findByTestId("countdowns-saved")).toBeInTheDocument();
  expect(patches()).toEqual([{ countdowns: { shma: { after_min: 6, gra: true } } }]);
  expect(el("netz-after_min")).toHaveValue(9);
  expect(save()).toBeDisabled();
});

it("refuse les minutes hors bornes, « seul » avant d'apparaître, et le Chema sans avis", async () => {
  const { patches } = await openPage();
  for (const bad of ["", "0", "61", "2.5"]) {
    type("netz-start_min", bad);
    expect(save()).toBeDisabled();
  }
  type("netz-start_min", "4");
  expect(el("netz-problem")).toHaveTextContent("avant d'être apparu");
  type("netz-start_min", "5");
  expect(save()).toBeEnabled();
  fireEvent.click(el("shma-mga"));
  expect(el("shma-problem")).toHaveTextContent("au moins un avis");
  expect(save()).toBeDisabled();
  fireEvent.click(el("shma-on")); // éteint : l'avis n'est plus exigé
  fireEvent.click(save());
  await waitFor(() => expect(patches()).toEqual([{ countdowns: { netz: { start_min: 5 }, shma: { mga: false, on: false } } }]));
});

it("a les mêmes textes dans les trois langues", () => {
  const [fr, he, en] = ["fr", "he", "en"].map((l) => Object.keys(i18n.getResource(l, i18n.options.defaultNS as string, "countdowns")).sort());
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
});
