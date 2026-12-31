import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import type { LayoutInput } from "@/lib/layoutDraft";
import { BOX, SITE, fakeServer, type Reply } from "@/test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

async function openPage(site: Partial<typeof SITE> = {}) {
  const state = { site: { ...SITE, ...site } };
  const change = (layout: LayoutInput) => { state.site = { ...state.site, layout: { ...state.site.layout, ...layout } }; };
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/site": () => [200, state.site],
    "PATCH /api/admin/site": (b) => { change(b.layout); return [200, state.site]; },
  });
  window.history.replaceState(null, "", "/admin/layout");
  render(<App />);
  await screen.findByTestId("layout-form");
  return { state, server, change, patches: () => server.calls.filter((c) => c.method === "PATCH").map((c) => (c.body as { layout: LayoutInput }).layout) };
}
const el = (id: string) => screen.getByTestId(`layout-${id}`);
const choose = (id: string, value: string) => fireEvent.change(el(id), { target: { value } });
const saved = async (key: string) => {
  fireEvent.click(el("save"));
  await waitFor(() => expect(el("saved")).toHaveTextContent(i18n.t(key)));
};
const order = () => within(el("screens")).getAllByRole("listitem").map((li) => li.dataset.testid!.replace("layout-screen-", ""));

it("enregistre en une fois, et seulement ce qui a changé", async () => {
  const { patches } = await openPage();
  fireEvent.click(el("mode-mixed"));
  fireEvent.click(el("countdown"));
  fireEvent.click(el("next-service"));
  await saved("common.saved");
  expect(patches()).toEqual([{ mode: "mixed", countdown: false, next_service: false }]);
});

it("échange deux panneaux et le dit", async () => {
  const { patches } = await openPage();
  choose("left", "weekday");
  expect(el("right")).toHaveValue("shabbat");
  expect(el("displaced")).toHaveTextContent("À droite : Horaires de Chabbat");
  await saved("common.saved");
  expect(patches()).toEqual([{ left: "weekday", right: "shabbat", bottom: "day_times" }]);
});

it("parcourir la liste au clavier ne dérange pas les autres panneaux", async () => {
  await openPage();
  for (const value of ["weekday", "day_times", "memorials"]) choose("left", value);
  expect([el("left"), el("right"), el("bottom")].map((s) => (s as HTMLSelectElement).value)).toEqual(["memorials", "weekday", "day_times"]);
  expect(el("displaced")).toBeEmptyDOMElement();
  // Une fois la liste quittée, on part du nouvel état.
  fireEvent.blur(el("left"));
  choose("left", "day_times");
  expect(el("bottom")).toHaveValue("none");
  fireEvent.blur(el("left")); // l'explication reste après avoir quitté la liste
  expect(el("displaced")).toHaveTextContent("En bas : Rien");
});

it("une relecture sans nouveauté ne gêne pas le choix en cours", async () => {
  const { server } = await openPage();
  choose("left", "weekday");
  const reads = () => server.calls.filter((c) => c.method === "GET" && c.path === "/api/admin/site").length;
  const before = reads();
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(reads()).toBe(before + 1));
  await act(() => new Promise((r) => setTimeout(r, 20)));
  choose("left", "memorials");
  expect(el("right")).toHaveValue("weekday");
});

it("les boutons monter et descendre gardent le focus", async () => {
  const { patches } = await openPage();
  expect(el("up-occasion")).toBeDisabled();
  el("up-shabbat").focus();
  fireEvent.click(el("up-shabbat"));
  expect(el("up-shabbat")).toHaveFocus();
  expect(el("moved")).toHaveTextContent("position 2 sur 10");
  fireEvent.click(el("up-shabbat"));
  expect(order().slice(0, 3)).toEqual(["shabbat", "occasion", "weekday"]);
  expect(el("down-shabbat")).toHaveFocus();
  choose("seconds-shabbat", "30");
  await saved("common.saved");
  const [{ screens }] = patches();
  expect(screens).toHaveLength(10);
  expect(screens![0]).toEqual({ type: "shabbat", on: true, seconds: 30, full: false });
});

it("n'envoie jamais une rotation vide ni une mauvaise durée", async () => {
  const { patches } = await openPage();
  choose("seconds-events", "4");
  expect(el("problem")).toHaveTextContent("5 à 120");
  expect(el("bad-events")).toBeInTheDocument();
  expect(el("save")).toBeDisabled();
  choose("seconds-events", "5");
  for (const s of SITE.layout.screens) fireEvent.click(el(`on-${s.type}`));
  expect(el("problem")).toHaveTextContent(i18n.t("layout.need_one"));
  fireEvent.submit(el("form"));
  expect(patches()).toEqual([]);
  fireEvent.click(el("on-weekday")); // placé à droite : rien pour le centre
  expect(el("center-empty")).toBeInTheDocument();
  expect(el("save")).toBeEnabled();
});

it("« en grand » ne se règle qu'en mixte ; les panneaux gardent leurs valeurs", async () => {
  await openPage();
  expect(screen.queryByTestId("layout-full-weekday")).toBeNull();
  expect(el("fixed-weekday")).toHaveTextContent("À droite");
  fireEvent.click(el("mode-full"));
  expect(screen.queryByTestId("layout-left")).toBeNull();
  expect(screen.queryByTestId("layout-fixed-weekday")).toBeNull();
  fireEvent.click(el("mode-mixed"));
  expect(el("left")).toHaveValue("shabbat");
  fireEvent.click(el("full-weekday"));
  expect(screen.queryByTestId("layout-fixed-weekday")).toBeNull();
  expect(el("fixed-shabbat")).toBeInTheDocument();
});

it("garde un changement fait ailleurs, même dans la liste des écrans", async () => {
  const { state, change } = await openPage();
  choose("seconds-events", "40");
  change({ screens: state.site.layout.screens.map((s) => (s.type === "halakha" ? { ...s, on: false } : s)) });
  await saved("layout.saved_merged");
  const kept = (type: string) => state.site.layout.screens.find((s) => s.type === type)!;
  expect([kept("events").seconds, kept("halakha").on]).toEqual([40, false]);
  expect(el("on-halakha")).not.toBeChecked();
});

it("sans changement ici, annonce ceux faits ailleurs et n'envoie rien", async () => {
  const { change, patches } = await openPage();
  change({ mode: "full" });
  await saved("site.changed_elsewhere");
  expect(el("mode-full")).toBeChecked();
  expect(patches()).toEqual([]);
});

it("dit quand un changement fait ailleurs a été remplacé, même relu avant d'enregistrer", async () => {
  const { state, change } = await openPage();
  choose("left", "memorials");
  change({ right: "memorials", bottom: "holy_times" });
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(el("bottom")).toHaveValue("holy_times"));
  await saved("layout.saved_replaced");
  expect(state.site.layout).toMatchObject({ left: "memorials", right: "shabbat", bottom: "holy_times" });
});

it("n'envoie pas une rotation vidée des deux côtés à la fois", async () => {
  const { change, patches } = await openPage();
  for (const s of SITE.layout.screens) if (s.type !== "events") fireEvent.click(el(`on-${s.type}`));
  change({ screens: SITE.layout.screens.map((s) => ({ ...s, on: s.type !== "events" })) });
  fireEvent.click(el("save"));
  await waitFor(() => expect(el("problem")).toHaveTextContent(i18n.t("layout.need_one")));
  expect(patches()).toEqual([]);
});

it("ce qu'on change pendant l'envoi reste affiché", async () => {
  const { server, state, change } = await openPage();
  let release!: (r: Reply) => void;
  server.routes["PATCH /api/admin/site"] = (b) => { change(b.layout); return new Promise((r) => { release = r; }); };
  fireEvent.click(el("mode-full"));
  fireEvent.click(el("save"));
  await waitFor(() => expect(release).toBeDefined());
  choose("seconds-events", "50");
  fireEvent.click(el("mode-panels")); // on revient sur le choix qui est en train de partir
  fireEvent(document, new Event("visibilitychange"));
  await act(() => new Promise((r) => setTimeout(r, 20)));
  await act(async () => release([200, state.site]));
  await waitFor(() => expect(el("save")).toBeEnabled());
  expect(el("seconds-events")).toHaveValue(50);
  expect(el("mode-panels")).toBeChecked();
  expect(state.site.layout.mode).toBe("full");
  expect(el("saved")).toHaveTextContent(i18n.t("common.unsaved_since"));
});

it("un échec garde la saisie et n'annonce pas d'enregistrement", async () => {
  const { server, patches } = await openPage();
  fireEvent.click(el("mode-full"));
  const read = server.routes["GET /api/admin/site"];
  server.routes["GET /api/admin/site"] = [500, { error: "storage" }];
  fireEvent.click(el("save"));
  await waitFor(() => expect(el("error")).toHaveTextContent(i18n.t("layout.not_saved")));
  expect(patches()).toEqual([]);
  server.routes["GET /api/admin/site"] = read;
  server.routes["PATCH /api/admin/site"] = [400, { error: "invalid_input", details: "layout : refusé" }];
  fireEvent.click(el("save"));
  await waitFor(() => expect(el("error")).toHaveTextContent("Mise en page : refusé"));
  expect(el("mode-full")).toBeChecked();
  expect(screen.queryByTestId("layout-saved")).toBeNull();
});

it("en hébreu, la gauche de l'écran reste à gauche ; l'aperçu suit le sens de l'écran", async () => {
  await i18n.changeLanguage("he");
  await openPage({ vertical: true });
  const zone = (id: string) => el(id).closest("[dir]")!;
  expect(zone("left").parentElement).toHaveAttribute("dir", "ltr");
  expect(zone("left").compareDocumentPosition(zone("right")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(zone("left")).toHaveAttribute("dir", "rtl");
  expect(screen.getByTestId("preview-vertical")).toBeInTheDocument();
});

it("a tous ses textes dans les trois langues", () => {
  const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  const [fr, he, en] = ["fr", "he", "en"].map((l) => keys(i18n.getResource(l, i18n.options.defaultNS as string, "layout")).sort());
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
});
