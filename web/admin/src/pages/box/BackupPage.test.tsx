import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import { BOX, SITE, fakeServer, type Reply } from "@/test-server";

/** Un envoi que le test fait avancer lui-même. */
class FakeXhr {
  static last: FakeXhr;
  upload: { onprogress?: (e: object) => void } = {};
  headers: Record<string, string> = {};
  status = 0; responseText = ""; timeout = 0; body: unknown; url = "";
  onload?: () => void; onerror?: () => void; onabort?: () => void; ontimeout?: () => void; onloadend?: () => void;
  constructor() { FakeXhr.last = this; }
  open(method: string, url: string) { this.url = `${method} ${url}`; }
  setRequestHeader(k: string, v: string) { this.headers[k] = v; }
  send(body: unknown) { this.body = body; }
  abort() { this.onabort?.(); this.onloadend?.(); }
  answer(status: number, body: object) { act(() => { this.status = status; this.responseText = JSON.stringify(body); this.onload?.(); this.onloadend?.(); }); }
}

const summary = (name: string, more = {}) => ({ created_at: "2026-12-30T08:00:00Z", name, counts: { prayers: 12, hazkarot: 3 }, images: 1, warnings: [], ...more });
const RECEIVED = { id: "abc", ...summary("Synagogue du fichier", { warnings: [
  { collection: "announcements", label: "Kiddouch", reason: "image_missing" }, { collection: "prayers", label: "", reason: "not_supported" },
  { collection: "site", label: "Synagogue du fichier", reason: "image_missing" },
] }) };

beforeEach(async () => { await i18n.changeLanguage("fr"); vi.stubGlobal("XMLHttpRequest", FakeXhr); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function openPage(routes: Record<string, Reply | (() => Reply)> = {}, previous: object | null = null) {
  const state = { previous, name: SITE.name };
  const server = fakeServer({
    ...BOX,
    "GET /api/admin/site": () => [200, { ...SITE, name: state.name }],
    "GET /api/admin/backup/previous": () => [200, { previous: state.previous }],
    ...routes,
  });
  window.history.replaceState(null, "", "/admin/backup");
  render(<App />);
  await screen.findByTestId("backup-title");
  return { state, posts: () => server.calls.filter((c) => c.method === "POST").map((c) => [c.path, c.body]), reads: (path: string) => server.calls.filter((c) => c.method === "GET" && c.path === path).length };
}
const choose = (file: File = new File(["x"], "sauvegarde", { type: "application/octet-stream" })) => fireEvent.change(screen.getByTestId("backup-file"), { target: { files: [file] } });
const click = (id: string) => fireEvent.click(screen.getByTestId(`backup-${id}`));

it("propose le téléchargement et prévient des noms ; pas de retour s'il n'y a rien avant", async () => {
  const { reads } = await openPage();
  expect(screen.getByTestId("backup-download")).toHaveAttribute("href", "/api/admin/backup");
  expect(screen.getByText(/noms de personnes/)).toBeInTheDocument();
  await waitFor(() => expect(reads("/api/admin/backup/previous")).toBe(1));
  expect(screen.queryByTestId("backup-previous")).toBeNull();
});

it("montre le contenu du fichier, et ne remplace qu'après confirmation", async () => {
  const { state, posts, reads } = await openPage({
    "POST /api/admin/backup/restore": () => { state.previous = summary("Avant"); return [200, RECEIVED]; },
  });
  choose();
  expect(FakeXhr.last.url).toBe("POST /api/admin/backup/upload");
  expect(FakeXhr.last.headers["Content-Type"]).toBe("application/zip");
  act(() => FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 }));
  expect(screen.getByTestId("backup-sending")).toHaveTextContent(/40\s%/);
  act(() => FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 }));
  expect(screen.getByTestId("backup-sending")).toHaveTextContent("Vérification");
  FakeXhr.last.answer(200, RECEIVED);
  const shown = await screen.findByTestId("backup-received");
  for (const text of ["Synagogue du fichier", "30 déc. 2026", "Offices et cours12", "Sponsors0", "Annonces : Kiddouch. Repris sans son image", "Offices et cours : sans titre. Laissé de côté", "Logo de la synagogue : absent du fichier"]) expect(shown).toHaveTextContent(text);
  click("restore");
  expect(posts()).toEqual([]);
  expect(screen.getByRole("dialog")).toHaveTextContent("Tout remplacer");
  const before = reads("/api/admin/site");
  click("confirm-yes");
  expect(await screen.findByTestId("backup-done")).toHaveTextContent("Kiddouch");
  expect(posts()).toEqual([["/api/admin/backup/restore", { id: "abc" }]]);
  expect(await screen.findByTestId("backup-previous")).toHaveTextContent("Avant");
  expect(reads("/api/admin/site")).toBeGreaterThan(before);
  expect(screen.queryByTestId("backup-received")).toBeNull();
});

it.each([
  [400, "backup_damaged", "abîmé"], [400, "not_a_backup", "pas une sauvegarde"], [400, "backup_too_new", "version plus récente"],
  [413, "too_large", "220 Mo"], [409, "busy", "reçoit déjà"], [408, "too_slow", "trop long"],
])("explique un envoi refusé : %s %s", async (status, code, text) => {
  await openPage();
  choose();
  FakeXhr.last.answer(status, { error: code });
  expect(await screen.findByTestId("backup-error")).toHaveTextContent(text);
  expect(screen.queryByTestId("backup-received")).toBeNull();
});

it("n'envoie pas un fichier trop gros, et laisse arrêter un envoi", async () => {
  await openPage();
  const big = new File(["x"], "gros.zip");
  Object.defineProperty(big, "size", { value: 221 * 1024 * 1024 });
  choose(big);
  expect(screen.getByTestId("backup-error")).toHaveTextContent("220 Mo");
  expect(screen.queryByTestId("backup-sending")).toBeNull();
  choose();
  click("abort");
  await waitFor(() => expect(screen.queryByTestId("backup-sending")).toBeNull());
  expect(screen.queryByTestId("backup-error")).toBeNull();
});

it.each<[Reply | "coupure", string]>([
  [[404, { error: "not_found" }], "Choisissez-le de nouveau"], [[409, { error: "changed_meanwhile" }], "rien n'a été remplacé"], ["coupure", "peut-être eu lieu"],
])("restauration refusée ou sans réponse : %s", async (reply, text) => {
  await openPage({ "POST /api/admin/backup/restore": () => { if (reply === "coupure") throw new TypeError("coupure"); return reply; } });
  choose();
  FakeXhr.last.answer(200, RECEIVED);
  await screen.findByTestId("backup-received");
  click("restore");
  click("confirm-yes");
  expect(await screen.findByTestId("backup-error")).toHaveTextContent(text);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByTestId("backup-done")).toBeNull();
});

it("revient à l'état d'avant, après confirmation", async () => {
  const { state, posts } = await openPage({
    "POST /api/admin/backup/undo": () => { state.previous = summary("Restaurée"); return [200, summary("Avant")]; },
  }, summary("Avant"));
  expect(await screen.findByTestId("backup-previous")).toHaveTextContent("Avant");
  click("undo");
  expect(posts()).toEqual([]);
  click("confirm-yes");
  expect(await screen.findByTestId("backup-done")).toHaveTextContent("revenu à l'état d'avant");
  await waitFor(() => expect(screen.getByTestId("backup-previous")).toHaveTextContent("Restaurée"));
});

it("session perdue pendant l'envoi : propose de se reconnecter", async () => {
  await openPage();
  choose();
  FakeXhr.last.answer(401, { error: "unauthorized" });
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});

it("a les mêmes textes dans les trois langues", () => {
  const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  const all = ["fr", "he", "en"].map((l) => ["backup", "errors"].flatMap((part) => keys(i18n.getResource(l, i18n.options.defaultNS as string, part))).sort());
  expect(all[1]).toEqual(all[0]);
  expect(all[2]).toEqual(all[0]);
});
