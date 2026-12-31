import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18n from "@/lib/i18n";
import * as site from "@/lib/site";
import { fakeServer } from "@/test-server";
import PrayersPage from "./PrayersPage";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

const prayer = (id: number, day_code: number, sort_order: number) => ({
  id, day_code, sort_order, service: `Office ${id}`, is_class: false, minyanim: [{ kind: "fixed", winter: "08:00", summer: "08:00" }],
  rounding: "none", reference_day: null, valid_from: null, valid_to: null, rosh_chodesh_only: false, created_at: "",
});

it("descend un office dans son groupe et renvoie tous les ids", async () => {
  const items = [prayer(1, 1, 0), prayer(2, 2, 1), prayer(3, 1, 2), prayer(4, 9, 3)];
  const server = fakeServer({ "GET /api/admin/prayers": [200, { items, total: 4 }], "POST /api/admin/prayers/reorder": [204] });
  render(<PrayersPage />);
  expect(await screen.findByTestId("prayers-9")).toHaveTextContent("Office 4");
  expect(screen.getByTestId("prayer-up-1")).toBeDisabled();
  fireEvent.click(screen.getByTestId("prayer-down-1"));
  await waitFor(() => expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ ids: [3, 2, 1, 4] }));
});

it("relit la liste quand le nouvel ordre est refusé", async () => {
  let items = [prayer(1, 1, 0), prayer(2, 1, 1)];
  fakeServer({
    "GET /api/admin/prayers": () => [200, { items, total: items.length }],
    "POST /api/admin/prayers/reorder": () => { items = [prayer(1, 1, 0), prayer(5, 1, 1)]; return [400, { error: "invalid_input" }]; },
  });
  render(<PrayersPage />);
  fireEvent.click(await screen.findByTestId("prayer-down-1"));
  expect(await screen.findByTestId("prayer-5")).toBeInTheDocument();
  expect(screen.queryByTestId("prayer-2")).toBeNull();
  expect(screen.getByTestId("move-error")).toBeInTheDocument();
});

const sections = () => [...document.querySelectorAll("section[data-testid]")].map((e) => (e as HTMLElement).dataset.testid);

it("groupe par jour dans l'ordre du calendrier, filtre et cherche", async () => {
  const items = [
    prayer(1, 7, 0), prayer(2, 99, 1), prayer(3, 1, 2), prayer(4, 13, 3),
    { ...prayer(5, 1, 4), service: 'ערבית מוצ"ש', description: "Salle Étude" },
  ];
  const server = fakeServer({ "GET /api/admin/prayers": [200, { items, total: 5 }], "POST /api/admin/prayers": [201, prayer(6, 13, 5)], "POST /api/admin/prayers/reorder": [204] });
  render(<PrayersPage />);
  await screen.findByTestId("prayer-1");
  expect(sections()).toEqual(["prayers-1", "prayers-13", "prayers-7", "prayers-99"]);
  expect(screen.getByTestId("prayers-7")).toHaveTextContent("Ticha Beav");
  expect(screen.queryByTestId("prayer-up-1")).toBeNull(); // jour particulier : l'ordre est celui de la journée

  const search = (value: string) => fireEvent.change(screen.getByTestId("prayers-search"), { target: { value } });
  search("מוצש");
  expect(screen.queryByTestId("prayer-3")).toBeNull();
  expect(screen.queryByTestId("prayer-up-5")).toBeNull(); // l'ordre ne se change pas dans une liste partielle
  search("etude");
  expect(screen.getByTestId("prayer-5")).toBeInTheDocument();
  search("zzz");
  expect(screen.getByRole("status")).toHaveTextContent(i18n.t("prayers.no_match"));
  search("");

  fireEvent.change(screen.getByTestId("prayers-day"), { target: { value: "1" } });
  expect(sections()).toEqual(["prayers-1"]);
  fireEvent.click(screen.getByTestId("prayer-down-3"));
  await waitFor(() => expect(server.calls.find((c) => c.path.endsWith("reorder"))?.body).toEqual({ ids: [1, 2, 5, 4, 3] }));

  // « Ajouter » part du jour filtré ; ce qu'on enregistre pour un autre jour reste visible.
  await waitFor(() => expect(screen.getByTestId("prayers-new-btn")).toBeEnabled());
  fireEvent.click(screen.getByTestId("prayers-new-btn"));
  expect(screen.getByTestId("pr-day")).toHaveValue("1");
  fireEvent.change(screen.getByTestId("pr-day"), { target: { value: "13" } });
  fireEvent.change(screen.getByTestId("pr-name"), { target: { value: "ערבית חג" } });
  fireEvent.change(screen.getByTestId("pr-time-0-winter"), { target: { value: "18:00" } });
  fireEvent.click(screen.getByTestId("pr-save"));
  await waitFor(() => expect(sections()).toHaveLength(4));

  search("zzz");
  fireEvent.click(screen.getByTestId("prayers-new-btn"));
  fireEvent.change(screen.getByTestId("pr-name"), { target: { value: "מנחה" } });
  fireEvent.change(screen.getByTestId("pr-time-0-winter"), { target: { value: "13:00" } });
  fireEvent.click(screen.getByTestId("pr-save"));
  await waitFor(() => expect(screen.getByTestId("prayers-search")).toHaveValue(""));
});

it("résume les réglages, même pour un ancien enregistrement", async () => {
  const items = [
    { ...prayer(1, 2, 0), service: "קבלת שבת" },
    { ...prayer(2, 1, 1), minyanim: [{ kind: "relative", anchor: "candle_lighting", offset_min: -10 }], reference_week: "earliest", weekdays: [1, 4], period: "ten_days", description: "Salle du haut", length_min: 45, hidden: true },
    { ...prayer(3, 13, 2), minyanim: [{ kind: "none" }], eve: true, days_before: 1 },
  ];
  fakeServer({ "GET /api/admin/prayers": [200, { items, total: 3 }] });
  render(<PrayersPage />);
  expect(await screen.findByTestId("prayer-1")).toHaveTextContent("le vendredi");
  for (const text of ["10 min avant : Entrée du Chabbat qui vient", "Le plus tôt de la semaine", "lundi, jeudi", "Dix jours de pénitence", "Salle du haut", "45 min", "Non affiché"]) {
    expect(screen.getByTestId("prayer-2")).toHaveTextContent(text);
  }
  expect(screen.getByTestId("prayer-3")).toHaveTextContent("Sans heure");
  expect(screen.getByTestId("prayer-3")).toHaveTextContent("la veille · montré 1 jour avant");
});

it("sépare les cours des offices, sans déplacer les offices quand on range les cours", async () => {
  const lesson = (id: number, order: number, more = {}) => ({ ...prayer(id, 1, order), service: `Cours ${id}`, is_class: true, ...more });
  const items = [lesson(1, 0, { teacher: "Rav Untel" }), prayer(2, 1, 1), lesson(3, 2), prayer(4, 2, 3)];
  const server = fakeServer({ "GET /api/admin/prayers": [200, { items, total: 4 }], "POST /api/admin/prayers/reorder": [204] });
  const { unmount } = render(<PrayersPage classes />);
  expect(await screen.findByTestId("prayer-1")).toHaveTextContent("Rav Untel");
  expect(screen.queryByTestId("prayer-2")).toBeNull();
  expect(screen.getByTestId("prayer-down-3")).toBeDisabled();
  fireEvent.click(screen.getByTestId("prayer-down-1"));
  await waitFor(() => expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ ids: [3, 2, 1, 4] }));
  fireEvent.change(screen.getByTestId("prayers-search"), { target: { value: "untel" } });
  expect(screen.queryByTestId("prayer-3")).toBeNull();
  fireEvent.click(screen.getByTestId("prayers-new-btn"));
  expect(screen.getByTestId("pr-teacher")).toBeInTheDocument();
  unmount();

  render(<PrayersPage />);
  expect(await screen.findByTestId("prayer-2")).toBeInTheDocument();
  expect(screen.queryByTestId("prayer-1")).toBeNull();
});

it.each([[false, false, true], [true, false, false], [false, true, false]])("cours en rotation : %s, en panneau : %s ; avertit : %s", async (rotation, panel, warns) => {
  fakeServer({ "GET /api/admin/prayers": [200, { items: [], total: 0 }] });
  vi.spyOn(site, "useBoardPlaces").mockReturnValue({ rotation, panel });
  const { unmount } = render(<MemoryRouter><PrayersPage classes /></MemoryRouter>);
  await screen.findByTestId("prayers-empty");
  expect(screen.queryByTestId("classes-unseen") !== null).toBe(warns);
  if (warns) expect(screen.getByRole("link")).toHaveAttribute("href", "/admin/layout");
  unmount();
  render(<MemoryRouter><PrayersPage /></MemoryRouter>);
  await screen.findByTestId("prayers-empty");
  expect(screen.queryByTestId("classes-unseen")).toBeNull();
});
