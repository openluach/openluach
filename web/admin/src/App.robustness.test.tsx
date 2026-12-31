import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import i18n from "@/lib/i18n";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BOX, SITE, fakeServer, type Reply } from "./test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function open(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App />);
}
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
/** Radix écoute les touchers extérieurs un instant après l'ouverture. */
async function touchOutside() {
  await act(() => new Promise((r) => setTimeout(r, 5)));
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
}
/** Une réponse qu'on libère quand on veut. */
function held() {
  let release!: (r: Reply) => void;
  const reply = new Promise<Reply>((r) => { release = r; });
  return { reply, release };
}
const ANN = { id: 3, title: "Kiddouch", body_md: "", language: "fr", start_at: "2027-01-05T08:00:00Z", end_at: null, priority: "normal", weight: 3, created_at: "", created_by: "box" };
const LIST = { "GET /api/admin/announcements": [200, { items: [ANN], total: 1 }] as Reply };

describe("réglages changés ailleurs", () => {
  function siteServer() {
    const state = { site: { ...SITE } };
    const server = fakeServer({
      ...BOX,
      "GET /api/admin/site": () => [200, state.site],
      "PATCH /api/admin/site": (b) => { state.site = { ...state.site, ...b }; return [200, state.site]; },
      "GET /api/admin/cities": [200, { items: [] }],
      "GET /api/admin/themes": [200, { items: ["modern_dark", "jerusalem"] }],
    });
    return { state, server, patches: () => server.calls.filter((c) => c.method === "PATCH").map((c) => c.body) };
  }

  it("relit à l'ouverture de la page et au retour sur l'onglet, sans écraser la saisie", async () => {
    const { state, patches } = siteServer();
    open("/admin");
    await screen.findByTestId("preview-horizontal");
    state.site = { ...state.site, name: "Ailleurs" };
    fireEvent.click(document.querySelector('a[href="/admin/site"]')!);
    expect(await screen.findByTestId("site-name")).toHaveValue("Ailleurs");

    type("site-candle", "22");
    state.site = { ...state.site, name: "Encore ailleurs" };
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(screen.getByTestId("site-name")).toHaveValue("Encore ailleurs"));
    expect(screen.getByTestId("site-candle")).toHaveValue(22);
    fireEvent.click(screen.getByTestId("site-save"));
    await screen.findByTestId("site-saved");
    expect(patches()).toEqual([{ candle_lighting_offset_min: 22 }]);
  });

  it("ne dit pas « Enregistré » quand le serveur a d'autres valeurs", async () => {
    const { state } = siteServer();
    open("/admin/site");
    await screen.findByTestId("site-form");
    state.site = { ...state.site, name: "Ailleurs" };
    fireEvent.click(screen.getByTestId("site-save"));
    expect(await screen.findByTestId("site-saved")).toHaveTextContent(i18n.t("site.changed_elsewhere"));
    expect(screen.getByTestId("site-name")).toHaveValue("Ailleurs");
  });

  it("ne se fie pas à une lecture commencée avant « Enregistrer »", async () => {
    const { reply, release } = held();
    const { state, server } = siteServer();
    open("/admin/site");
    await screen.findByTestId("site-form");
    const normal = server.routes["GET /api/admin/site"];
    server.routes["GET /api/admin/site"] = () => reply; // lecture lente, partie avant le changement
    const reads = () => server.calls.filter((c) => c.method === "GET" && c.path === "/api/admin/site").length;
    const before = reads();
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(reads()).toBe(before + 1));
    server.routes["GET /api/admin/site"] = normal;
    state.site = { ...state.site, name: "Ailleurs" };
    fireEvent.click(screen.getByTestId("site-save"));
    await act(async () => { release([200, SITE]); });
    expect(await screen.findByTestId("site-saved")).toHaveTextContent(i18n.t("site.changed_elsewhere"));
    expect(screen.getByTestId("site-name")).toHaveValue("Ailleurs");
  });

  it("dit quand la saisie a changé pendant l'envoi", async () => {
    const { reply, release } = held();
    const { state, server } = siteServer();
    server.routes["PATCH /api/admin/site"] = () => reply;
    open("/admin/site");
    await screen.findByTestId("site-form");
    type("site-name", "Premier");
    fireEvent.click(screen.getByTestId("site-save"));
    await waitFor(() => expect(screen.getByTestId("site-save")).toBeDisabled());
    type("site-candle", "22");
    await act(async () => { release([200, { ...state.site, name: "Premier" }]); });
    expect(await screen.findByTestId("site-saved")).toHaveTextContent(i18n.t("common.unsaved_since"));
    expect(screen.getByTestId("site-candle")).toHaveValue(22);
  });

  it("on peut remettre un thème changé ailleurs", async () => {
    const { state, patches } = siteServer();
    open("/admin/theme");
    await waitFor(() => expect(screen.getByTestId("theme-modern_dark")).toBeEnabled());
    state.site = { ...state.site, theme: "jerusalem" };
    fireEvent.click(screen.getByTestId("theme-modern_dark")); // encore affiché comme actif
    await waitFor(() => expect(patches()).toEqual([{ theme: "modern_dark" }]));
  });
});

describe("dialogues", () => {
  it("un formulaire ne se ferme ni pendant l'envoi, ni en touchant à côté", async () => {
    const { reply, release } = held();
    fakeServer({ ...BOX, ...LIST, "POST /api/admin/announcements": () => reply });
    open("/admin/content/announcements");
    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    type("ann-title", "Texte long à taper");
    await touchOutside();
    expect(screen.getByTestId("ann-title")).toHaveValue("Texte long à taper");

    fireEvent.click(screen.getByTestId("ann-save"));
    await waitFor(() => expect(screen.getByTestId("ann-save")).toBeDisabled());
    escape();
    expect(screen.getByTestId("ann-form")).toBeInTheDocument();
    await act(async () => { release([500, { error: "storage" }]); });
    expect(await screen.findByTestId("ann-error")).toHaveTextContent(i18n.t("errors.server"));
    expect(screen.getByTestId("ann-title")).toHaveValue("Texte long à taper");
    escape();
    await waitFor(() => expect(screen.queryByTestId("ann-form")).toBeNull());
  });

  it("une confirmation ne se ferme pas pendant l'envoi", async () => {
    let fail!: (e: Error) => void;
    const onCancel = vi.fn();
    render(<ConfirmDialog open message="?" onCancel={onCancel} onConfirm={() => new Promise((_, r) => { fail = r; })} confirmLabel="oui" cancelLabel="non" testIdPrefix="c" />);
    fireEvent.click(screen.getByTestId("c-yes"));
    escape();
    await touchOutside();
    expect(screen.getByTestId("c-no")).toBeDisabled();
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => fail(new Error("refusé")));
    expect(screen.getByRole("alert")).toHaveTextContent("refusé");
    escape();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("session perdue", () => {
  it("on se reconnecte par-dessus la saisie, puis on l'enregistre", async () => {
    let paired = true;
    const guard = (reply: Reply) => (): Reply => (paired ? reply : [401, { error: "unauthorized" }]);
    const server = fakeServer({
      ...BOX,
      "GET /api/admin/announcements": guard([200, { items: [ANN], total: 1 }]),
      "POST /api/admin/announcements": guard([201, ANN]),
      "POST /api/admin/pair": () => { paired = true; return [200, { authenticated: true }]; },
    });
    open("/admin/content/announcements");
    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    type("ann-title", "À ne pas perdre");
    paired = false;
    fireEvent.click(screen.getByTestId("ann-save"));
    expect(await screen.findByTestId("session-lost")).toHaveTextContent(i18n.t("session.lost"));
    escape();
    type("pair-code", "123456");
    fireEvent.click(screen.getByTestId("pair-submit"));
    await waitFor(() => expect(screen.queryByTestId("session-lost")).toBeNull());
    expect(screen.getByTestId("ann-title")).toHaveValue("À ne pas perdre");
    fireEvent.click(screen.getByTestId("ann-save"));
    await waitFor(() => expect(screen.queryByTestId("ann-form")).toBeNull());
    expect(server.calls.filter((c) => c.method === "POST" && c.path.endsWith("announcements"))).toHaveLength(2);
  });

  it("les données refusées sont rechargées après la reconnexion", async () => {
    let paired = false;
    fakeServer({
      ...BOX,
      "GET /api/admin/announcements": () => (paired ? [200, { items: [ANN], total: 1 }] : [401, { error: "unauthorized" }]),
      "POST /api/admin/pair": () => { paired = true; return [200, { authenticated: true }]; },
    });
    open("/admin/content/announcements");
    await screen.findByTestId("session-lost");
    type("pair-code", "123456");
    fireEvent.click(screen.getByTestId("pair-submit"));
    expect(await screen.findByTestId("ann-row-3")).toBeInTheDocument();
  });

  it("une déconnexion voulue ne garde rien", async () => {
    fakeServer({ ...BOX, ...LIST, "POST /api/admin/logout": [204] });
    open("/admin/content/announcements");
    await screen.findByTestId("ann-row-3");
    fireEvent.click(screen.getByTestId("logout-btn"));
    expect(await screen.findByTestId("pair-code")).toBeInTheDocument();
    expect(screen.queryByTestId("session-lost")).toBeNull();
    expect(screen.queryByTestId("ann-row-3")).toBeNull();
  });
});

describe("sonde et délais", () => {
  it("une réponse coupée n'est pas une session fermée", async () => {
    vi.useFakeTimers();
    fakeServer({ ...BOX, "GET /api/admin/me": [401, { error: "unauthorized" }] });
    const answer = globalThis.fetch;
    let cut = true;
    globalThis.fetch = (async (input: Request) => {
      if (!cut || !input.url.endsWith("/me")) return answer(input);
      return new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode('{"au')); c.error(new TypeError("terminated")); } }));
    }) as typeof fetch;
    open("/admin");
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId("server-unreachable")).toBeInTheDocument();
    cut = false;
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(screen.getByTestId("pair-code")).toBeInTheDocument();
  });

  it("une lecture sans réponse s'arrête à 10 s et se relance", async () => {
    vi.useFakeTimers();
    let stuck = true;
    fakeServer({ ...BOX, "GET /api/admin/announcements": () => (stuck ? new Promise<Reply>(() => {}) : LIST["GET /api/admin/announcements"]) });
    open("/admin/content/announcements");
    for (let i = 0; i < 5; i++) await act(() => vi.advanceTimersByTimeAsync(1)); // sonde, session, réglages, puis la page
    await act(() => vi.advanceTimersByTimeAsync(9_000));
    expect(screen.queryByTestId("retry")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(screen.getByText(i18n.t("errors.timeout"))).toBeInTheDocument();
    stuck = false;
    fireEvent.click(screen.getByTestId("retry"));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId("ann-row-3")).toBeInTheDocument();
  });
});

it("saisit et montre les heures de la synagogue, même depuis un autre fuseau", async () => {
  const site = { ...SITE, timezone: "Pacific/Kiritimati" }; // UTC+14, jamais le fuseau de la machine de test
  const server = fakeServer({ ...BOX, ...LIST, "GET /api/admin/site": [200, site], "PATCH /api/admin/announcements/3": [200, ANN] });
  open("/admin/content/announcements");
  expect(await screen.findByTestId("ann-row-3")).toHaveTextContent("22:00");
  expect(screen.getByTestId("zone-note")).toHaveTextContent("Pacific/Kiritimati");
  fireEvent.click(screen.getByTestId("ann-edit-3"));
  expect(screen.getByTestId("ann-start")).toHaveValue("2027-01-05T22:00");
  type("ann-start", "2027-01-06T09:00");
  fireEvent.click(screen.getByTestId("ann-save"));
  await waitFor(() => expect(server.calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ start_at: "2027-01-05T19:00:00.000Z" }));
});

it("une alerte révoquée puis modifiée redevient révocable dans le tableau", async () => {
  const alert = { id: 1, message: "Fuite", language: "fr", style: "info", start_at: "2027-01-01T08:00:00Z", expires_at: "2027-01-02T08:00:00Z", dismissed_at: "2027-01-01T09:00:00Z" as string | null };
  fakeServer({
    ...BOX, "GET /api/admin/urgent-alerts": () => [200, { items: [alert], total: 1 }],
    "PATCH /api/admin/urgent-alerts/1": () => { alert.dismissed_at = null; return [200, alert]; },
  });
  open("/admin/content/alerts");
  expect(await screen.findByText(/Révoquée le/)).toBeInTheDocument();
  fireEvent.click(screen.getByTestId("alerts-edit-1"));
  fireEvent.click(screen.getByTestId("al-save"));
  expect(await screen.findByTestId("alerts-dismiss-1")).toBeInTheDocument();
});

it("les textes libres suivent le sens de leur écriture", async () => {
  fakeServer({ ...BOX, ...LIST });
  open("/admin/content/announcements");
  expect((await screen.findByText("Kiddouch")).tagName).toBe("BDI");
  fireEvent.click(screen.getByTestId("ann-edit-3"));
  expect(screen.getByTestId("ann-title")).toHaveAttribute("dir", "auto");
  expect(screen.getByTestId("ann-body")).toHaveAttribute("dir", "auto");
});
