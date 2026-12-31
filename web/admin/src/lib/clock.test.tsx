import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import { formatGap, type BoxClock } from "@/lib/clock";
import { BOX, SITE, fakeServer, type Reply } from "@/test-server";

process.env.TZ = "America/New_York"; // le fuseau du téléphone ne doit rien changer

const NOW = Date.parse("2027-01-05T10:00:00Z"); // midi à Jérusalem
const MIN = 60_000;
const DAY = 86_400_000;
let phone = NOW;
let ticks = 0;

beforeEach(async () => {
  phone = NOW; ticks = 0;
  vi.spyOn(Date, "now").mockImplementation(() => phone);
  vi.spyOn(performance, "now").mockImplementation(() => ticks);
  await i18n.changeLanguage("fr");
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const pass = (ms: number) => { phone += ms; ticks += ms; };

/** Une box décalée de [gap] ; [trip] : durée de chaque aller-retour. */
function box(gap: number, source: BoxClock["source"], { trip = 0, synced = 0 as number | null, allowed = source !== "internet" } = {}) {
  const state = { gap, trip, source, allowed, synced: source === "device" ? null : synced };
  const answer = (): Reply => {
    pass(state.trip / 2);
    const now = phone + state.gap;
    pass(state.trip / 2);
    return [200, { now: new Date(now).toISOString(), source: state.source, synced_at: state.synced === null ? null : new Date(now - state.synced).toISOString(), phone_allowed: state.allowed }];
  };
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/clock": answer,
    "POST /api/admin/clock": (b) => { state.gap = Date.parse(b.now) - phone; state.source = "phone"; state.synced = 0; return answer(); },
    "GET /api/admin/cities": [200, { items: [] }],
  });
  const asked = () => server.calls.filter((c) => c.path === "/api/admin/clock");
  return { state, server, asked, posts: () => asked().filter((c) => c.method === "POST") };
}
async function open(path = "/admin") {
  window.history.replaceState(null, "", path);
  render(<App />);
  await screen.findByTestId(path === "/admin" ? "clock-line" : "site-form");
  await act(() => new Promise((r) => setTimeout(r, 20)));
}
const comeBack = async (asked: () => unknown[]) => {
  const before = asked().length;
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(asked().length).toBeGreaterThan(before));
  await act(() => new Promise((r) => setTimeout(r, 20)));
};
const warning = () => screen.queryByTestId("clock-warning");

it("prévient sur toutes les pages, avec les deux heures de la synagogue et le sens de l'écart", async () => {
  box(-4 * MIN, "device");
  await open("/admin/site");
  expect(warning()).toHaveTextContent("retarde de 4 minutes");
  expect(screen.getByTestId("clock-board")).toHaveTextContent("11:56");
  expect(screen.getByTestId("clock-phone")).toHaveTextContent("12:00");
  expect(warning()).toHaveTextContent(i18n.t("clock.check_phone"));
});

it("prévient à partir de 60 s, dans les deux sens", async () => {
  const { state, asked, posts } = box(59_999, "device");
  await open();
  expect(warning()).toBeNull();
  state.gap = 60_000;
  await comeBack(asked);
  expect(warning()).toHaveTextContent("avance de 1 minute");
  state.gap = -59_999;
  await comeBack(asked);
  expect(warning()).toBeNull();
  expect(posts()).toEqual([]); // jamais tout seul
});

it("compte le milieu de l'aller-retour et ignore une réponse trop lente", async () => {
  const { state, asked } = box(-58_000, "device", { trip: 5_000 });
  await open();
  expect(warning()).toBeNull(); // sans la correction, l'écart semblerait dépasser 60 s
  state.gap = 58_000;
  await comeBack(asked);
  expect(warning()).toBeNull();
  Object.assign(state, { gap: -10 * MIN, trip: 5_001 });
  const before = asked().length;
  await comeBack(asked);
  expect(asked().length).toBe(before + 2); // un second essai, puis on renonce
  expect(warning()).toBeNull();
  state.trip = 0;
  await comeBack(asked);
  expect(warning()).toBeInTheDocument();
});

it("met le tableau à l'heure du téléphone au moment du clic", async () => {
  const { posts } = box(-4 * MIN, "phone");
  await open();
  pass(90_000);
  fireEvent.click(screen.getByTestId("clock-set"));
  await screen.findByTestId("clock-done");
  expect(posts().map((c) => c.body)).toEqual([{ now: new Date(NOW + 90_000).toISOString() }]);
  expect(warning()).toBeNull();
  expect(screen.getByTestId("clock-done").closest('[tabindex="-1"]')).toHaveFocus();
  expect(screen.getByTestId("clock-line")).toHaveTextContent("Donnée par un téléphone");
  fireEvent.click(document.querySelector('a[href="/admin/site"]')!);
  await waitFor(() => expect(screen.queryByTestId("clock-done")).toBeNull());
});

it("heure d'Internet : pas de bouton, c'est le téléphone qu'on soupçonne", async () => {
  box(-4 * MIN, "internet", { synced: 2 * DAY });
  await open();
  expect(warning()).toHaveTextContent(i18n.t("clock.internet"));
  expect(screen.queryByTestId("clock-set")).toBeNull();
});

it("heure d'Internet dont la box n'est plus sûre : elle accepte le téléphone, le bouton revient", async () => {
  box(-4 * MIN, "internet", { synced: 2 * DAY, allowed: true });
  await open();
  expect(screen.getByTestId("clock-set")).toBeInTheDocument();
  expect(warning()).toHaveTextContent(i18n.t("clock.check_phone"));
});

it("refus « internet_time » : même explication, sans bouton", async () => {
  const { server } = box(-4 * MIN, "phone");
  server.routes["POST /api/admin/clock"] = [409, { error: "internet_time" }];
  await open();
  fireEvent.click(screen.getByTestId("clock-set"));
  await waitFor(() => expect(warning()).toHaveTextContent(i18n.t("clock.internet")));
  expect(screen.queryByTestId("clock-set")).toBeNull();
  expect(screen.queryByTestId("clock-error")).toBeNull();
});

it("un autre échec laisse le bouton et le dit", async () => {
  const { server } = box(-4 * MIN, "device");
  server.routes["POST /api/admin/clock"] = [500, { error: "storage" }];
  await open();
  fireEvent.click(screen.getByTestId("clock-set"));
  expect(await screen.findByTestId("clock-error")).toHaveTextContent(i18n.t("errors.server"));
  expect(screen.getByTestId("clock-set")).toBeEnabled();
});

it("la ligne du tableau de bord dit d'où vient l'heure", async () => {
  const { state, asked } = box(0, "internet", { synced: DAY });
  await open();
  const line = screen.getByTestId("clock-line");
  expect(line).toHaveTextContent(/5 janv. 2027.*12:00.*Internet.*4 janv. 2027/);
  Object.assign(state, { source: "device", synced: null });
  await comeBack(asked);
  expect(line).toHaveTextContent(i18n.t("clock.source.device"));
});

it("un ancien écart n'est jamais montré avec une nouvelle réponse", async () => {
  const { state, asked } = box(-4 * MIN, "phone");
  await open();
  Object.assign(state, { gap: 0, source: "internet", trip: 6_000 });
  await comeBack(asked);
  expect(warning()).toBeNull();
  expect(screen.getByTestId("clock-line")).not.toHaveTextContent(i18n.t("clock.line"));
});

it("le téléphone remis à l'heure page ouverte : on compare de nouveau", async () => {
  const { state, server } = box(-4 * MIN, "device");
  await open();
  expect(screen.getByTestId("clock-line")).toHaveTextContent("11:56");
  phone -= 4 * MIN; // le compteur, lui, n'a pas bougé
  state.gap = 0;
  await waitFor(() => expect(warning()).toBeNull(), { timeout: 3_000 });
  await waitFor(() => expect(screen.getByTestId("clock-line")).toHaveTextContent("11:56"));
  // Même si la box ne répond plus, l'ancien écart ne reste pas.
  state.gap = -10 * MIN;
  fireEvent.focus(window);
  await waitFor(() => expect(warning()).toBeInTheDocument());
  server.down = true;
  phone -= 10 * MIN;
  await waitFor(() => expect(warning()).toBeNull(), { timeout: 3_000 });
});

it("réglage reçu mais réponse perdue : on relit la box", async () => {
  const { state, server } = box(-4 * MIN, "device");
  server.routes["POST /api/admin/clock"] = () => { state.gap = 0; state.source = "phone"; state.synced = 0; return [500, { error: "storage" }]; };
  await open();
  fireEvent.click(screen.getByTestId("clock-set"));
  await waitFor(() => expect(warning()).toBeNull());
});

it("une erreur ne revient pas plus tard, et une lecture d'avant le réglage ne compte plus", async () => {
  const { server, asked } = box(-4 * MIN, "device");
  const set = server.routes["POST /api/admin/clock"];
  server.routes["POST /api/admin/clock"] = [500, { error: "storage" }];
  await open();
  fireEvent.click(screen.getByTestId("clock-set"));
  await screen.findByTestId("clock-error");
  await comeBack(asked);
  expect(screen.queryByTestId("clock-error")).toBeNull();

  server.routes["POST /api/admin/clock"] = set;
  let release!: (r: Reply) => void;
  const old: Reply = [200, { now: new Date(phone - 4 * MIN).toISOString(), source: "device", synced_at: null, phone_allowed: true }];
  server.routes["GET /api/admin/clock"] = () => new Promise((r) => { release = r; });
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(release).toBeDefined());
  fireEvent.click(screen.getByTestId("clock-set"));
  await screen.findByTestId("clock-done");
  await act(async () => { release(old); await new Promise((r) => setTimeout(r, 20)); });
  expect(warning()).toBeNull();
});

it("montre le jour quand il n'est pas le même", async () => {
  box(-3 * DAY, "device");
  await open();
  expect(warning()).toHaveTextContent("retarde de 3 jours");
  expect(screen.getByTestId("clock-board")).toHaveTextContent("2 janv. 2027");
});

it("écrit l'écart dans les trois langues", () => {
  expect(formatGap(-125 * MIN, "fr").replaceAll("\u00a0", " ")).toBe("2 heures et 5 minutes");
  expect(formatGap(25 * 60 * MIN, "en")).toBe("1 day and 1 hour");
  expect(formatGap(4 * MIN, "he")).toContain("דקות");
  const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v) : [k]));
  const [fr, he, en] = ["fr", "he", "en"].map((l) => keys(i18n.getResource(l, i18n.options.defaultNS as string, "clock")));
  expect(he).toEqual(fr);
  expect(en).toEqual(fr);
  expect(SITE.timezone).toBe("Asia/Jerusalem");
});
