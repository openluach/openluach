import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import i18n from "@/lib/i18n";
import { BOX, SITE, fakeServer } from "./test-server";

beforeEach(async () => {
  await i18n.changeLanguage("fr");
  window.history.replaceState(null, "", "/admin");
});

const UNPAIRED = { ...BOX, "GET /api/admin/me": [401, { error: "unauthorized" }] as [number, unknown] };

describe("première page", () => {
  it("demande le code sur la box", async () => {
    fakeServer(UNPAIRED);
    render(<App />);
    const input = await screen.findByTestId("pair-code");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
  });

  it.each([
    ["404", [404, "404 page not found"]],
    ["une page HTML", [200, "<!doctype html>"]],
    ["une erreur 500", [500, { error: "internal_error" }]],
  ])("ne demande pas le code si %s répond à la place de la box", async (_, reply) => {
    fakeServer({ ...BOX, "GET /api/admin/me": reply as [number, unknown] });
    render(<App />);
    expect(await screen.findByTestId("server-unreachable")).toBeInTheDocument();
    expect(screen.queryByTestId("pair-code")).toBeNull();
  });

  it("une panne réseau : message, puis nouvel essai", async () => {
    vi.useFakeTimers();
    try {
      const server = fakeServer(UNPAIRED);
      server.down = true;
      render(<App />);
      await act(() => vi.advanceTimersByTimeAsync(10));
      expect(screen.getByTestId("server-unreachable")).toBeInTheDocument();
      server.down = false;
      await act(() => vi.advanceTimersByTimeAsync(3100));
      expect(screen.getByTestId("pair-code")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("appairage", () => {
  async function submit(code: string) {
    fireEvent.change(await screen.findByTestId("pair-code"), { target: { value: code } });
    fireEvent.click(screen.getByTestId("pair-submit"));
  }

  it.each([
    [401, "bad_code"], [401, "no_code"], [429, "too_many_attempts"],
  ])("explique l'erreur %s %s", async (status, code) => {
    fakeServer({ ...UNPAIRED, "POST /api/admin/pair": [status, { error: code }] });
    render(<App />);
    await submit("123456");
    expect(await screen.findByTestId("pair-error")).toHaveTextContent(i18n.t(`errors.${code}`));
    expect(screen.getByTestId("pair-code")).toHaveValue("");
  });

  it("explique une coupure réseau", async () => {
    const server = fakeServer(UNPAIRED);
    render(<App />);
    await screen.findByTestId("pair-code");
    server.down = true;
    await submit("123456");
    expect(await screen.findByTestId("pair-error")).toHaveTextContent(i18n.t("errors.network"));
  });

  it("nettoie le code collé puis ouvre le tableau de bord", async () => {
    const server = fakeServer({ ...UNPAIRED, "POST /api/admin/pair": [200, { authenticated: true }] });
    render(<App />);
    await submit("123 456");
    await waitFor(() => expect(screen.getByTestId("dashboard-title")).toHaveTextContent(SITE.name));
    expect(server.calls.find((c) => c.path === "/api/admin/pair")?.body).toEqual({ code: "123456" });
  });

  it("un code incomplet ne part pas", async () => {
    fakeServer(UNPAIRED);
    render(<App />);
    fireEvent.change(await screen.findByTestId("pair-code"), { target: { value: "12345" } });
    expect(screen.getByTestId("pair-submit")).toBeDisabled();
  });
});

describe("session de la box", () => {
  it("un 401 en cours de route ramène au code", async () => {
    window.history.replaceState(null, "", "/admin/prayers");
    fakeServer({ ...BOX, "GET /api/admin/prayers": [401, { error: "unauthorized" }] });
    render(<App />);
    expect(await screen.findByTestId("pair-code")).toBeInTheDocument();
  });

  it("montre les pages du menu", async () => {
    fakeServer(BOX);
    render(<App />);
    await screen.findByTestId("preview-horizontal");
    const links = [...screen.getByTestId("nav").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/admin/hazkarot");
  });

  it("montre le rapport d'import et l'efface", async () => {
    const server = fakeServer({ ...BOX, "GET /api/admin/import-report": [200, { warnings: ["Office « exemple » ignoré"] }], "DELETE /api/admin/import-report": [204] });
    render(<App />);
    expect(await screen.findByTestId("import-report")).toHaveTextContent("Office « exemple » ignoré");
    fireEvent.click(screen.getByTestId("import-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("import-report")).toBeNull());
    expect(server.calls.some((c) => c.method === "DELETE")).toBe(true);
  });
});

describe("thème", () => {
  const THEMES = { "GET /api/admin/themes": [200, { items: ["modern_dark", "jerusalem", "inconnu"] }] as [number, unknown] };
  beforeEach(() => window.history.replaceState(null, "", "/admin/theme"));

  it("enregistre aussitôt et n'envoie que le thème", async () => {
    const server = fakeServer({ ...BOX, ...THEMES, "PATCH /api/admin/site": (b) => [200, { ...SITE, ...b }] });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("theme-modern_dark")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByTestId("theme-inconnu")).toHaveTextContent("inconnu");
    fireEvent.click(screen.getByTestId("theme-jerusalem"));
    await waitFor(() => expect(screen.getByTestId("theme-jerusalem")).toBeEnabled());
    expect(screen.getByTestId("theme-jerusalem")).toHaveAttribute("aria-pressed", "true");
    expect(server.calls.find((c) => c.method === "PATCH")?.body).toEqual({ theme: "jerusalem" });
  });

  it("revient à l'ancien choix si l'enregistrement échoue", async () => {
    fakeServer({ ...BOX, ...THEMES, "PATCH /api/admin/site": [500, { error: "storage" }] });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("theme-jerusalem")).toBeEnabled());
    fireEvent.click(screen.getByTestId("theme-jerusalem"));
    expect(await screen.findByTestId("theme-error")).toHaveTextContent(i18n.t("errors.server"));
    expect(screen.getByTestId("theme-modern_dark")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("theme-jerusalem")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("contenus sur la box", () => {
  const announcement = {
    id: 3, title: "Kiddouch", body_md: "Après l'office", language: "fr", start_at: "2027-01-05T08:00:00Z", end_at: null,
    priority: "important", weight: 2, created_at: "2027-01-01T08:00:00Z", created_by: "box",
  };

  it("« Modifier » montre l'annonce choisie, puis « Nouvelle » un formulaire vide", async () => {
    window.history.replaceState(null, "", "/admin/content/announcements");
    const server = fakeServer({
      ...BOX, "GET /api/admin/announcements": [200, { items: [announcement], total: 1 }], "PATCH /api/admin/announcements/3": (b) => [200, { ...announcement, ...b }],
    });
    render(<App />);
    fireEvent.click(await screen.findByTestId("ann-edit-3"));
    expect(screen.getByTestId("ann-title")).toHaveValue("Kiddouch");
    expect(screen.getByTestId("ann-body")).toHaveValue("Après l'office");
    expect(screen.getByTestId("ann-priority")).toHaveValue("important");
    fireEvent.change(screen.getByTestId("ann-body"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("ann-save"));
    await waitFor(() => expect(screen.queryByTestId("ann-form")).toBeNull());
    expect(server.calls.find((c) => c.method === "PATCH")?.body).toEqual({
      title: "Kiddouch", body_md: "", language: "fr", start_at: "2027-01-05T08:00:00.000Z", end_at: null, priority: "important", weight: 2,
      image_media_id: null, image_only: false, hebrew_from: null, hebrew_to: null, yearly: false, weekdays: null, hours: null, seconds: null, full: false, exclusive: false, hidden: false,
    });
    fireEvent.click(screen.getByTestId("ann-new-btn"));
    expect(screen.getByTestId("ann-title")).toHaveValue("");
    expect(screen.getByTestId("ann-lang")).toHaveValue("he"); // langue du tableau
  });

  it("halakha : « toujours » par défaut, puis date hébraïque de chaque année", async () => {
    window.history.replaceState(null, "", "/admin/content/halakha");
    const server = fakeServer({ ...BOX, "GET /api/admin/halakha": [200, { items: [], total: 0 }], "POST /api/admin/halakha": (b) => [201, { id: 1, created_at: "", ...b }] });
    render(<App />);
    fireEvent.click(await screen.findByTestId("halakha-new-btn"));
    fireEvent.change(screen.getByTestId("hl-text"), { target: { value: "Texte" } });
    expect(screen.getByTestId("hl-when-kind")).toHaveValue("always");
    fireEvent.click(screen.getByTestId("hl-save"));
    await waitFor(() => expect(server.calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(server.calls.find((c) => c.method === "POST")?.body).toMatchObject({ for_date_civil: null, for_date_hebrew: null, recurrence_rule: null, source_label: "" });

    await waitFor(() => expect(screen.queryByTestId("halakha-form")).toBeNull());
    fireEvent.click(await screen.findByTestId("halakha-new-btn"));
    fireEvent.change(screen.getByTestId("hl-text"), { target: { value: "Pessa'h" } });
    fireEvent.change(screen.getByTestId("hl-when-kind"), { target: { value: "hebrew" } });
    fireEvent.click(screen.getByTestId("hl-save"));
    expect(await screen.findByText(i18n.t("errors.date_required"))).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("hl-heb-day"), { target: { value: "15" } });
    fireEvent.change(screen.getByTestId("hl-heb-month"), { target: { value: "Nisan" } });
    fireEvent.click(screen.getByTestId("hl-save"));
    await waitFor(() => expect(server.calls.filter((c) => c.method === "POST")).toHaveLength(2));
    expect(server.calls.filter((c) => c.method === "POST")[1].body).toMatchObject({ for_date_hebrew: "Nisan-15", for_date_civil: null });
  });

  it("événement : passer à la date hébraïque efface la date civile ; le refus du serveur est lisible", async () => {
    window.history.replaceState(null, "", "/admin/content/events");
    const event = { id: 4, title: "Cours", description_md: "", language: "fr", location_label: "Salle", at_civil_date: "2027-02-01", at_hebrew_date: null, at_time: "20:00", created_at: "" };
    const server = fakeServer({ ...BOX, "GET /api/admin/events": [200, { items: [event], total: 1 }], "PATCH /api/admin/events/4": [400, { error: "invalid_input", details: "at_hebrew_date : jour inexistant" }] });
    render(<App />);
    fireEvent.click(await screen.findByTestId("events-edit-4"));
    expect(screen.getByTestId("ev-date")).toHaveValue("2027-02-01");
    fireEvent.change(screen.getByTestId("ev-date-kind"), { target: { value: "hebrew" } });
    fireEvent.change(screen.getByTestId("ev-heb-day"), { target: { value: "30" } });
    fireEvent.change(screen.getByTestId("ev-heb-year"), { target: { value: "5787" } });
    fireEvent.change(screen.getByTestId("ev-location"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("ev-save"));
    expect(await screen.findByText(/jour inexistant/)).toHaveTextContent(i18n.t("errors.invalid_input"));
    expect(server.calls.find((c) => c.method === "PATCH")?.body).toEqual({
      title: "Cours", description_md: "", language: "fr", at_civil_date: null, at_hebrew_date: "5787-Tishrei-30", at_time: "20:00", location_label: "",
    });
  });

  it("alerte : prévient quand le texte ne tiendra pas sur une ligne, sauf si elle est critique", async () => {
    window.history.replaceState(null, "", "/admin/content/alerts");
    fakeServer({ ...BOX, "GET /api/admin/urgent-alerts": [200, { items: [], total: 0 }] });
    render(<App />);
    fireEvent.click(await screen.findByTestId("alerts-new-btn"));
    fireEvent.change(screen.getByTestId("al-msg"), { target: { value: "a".repeat(81) } });
    expect(screen.getByTestId("al-count")).toHaveTextContent(i18n.t("common.too_long"));
    fireEvent.click(screen.getByLabelText(i18n.t("alerts.styles.critical")));
    expect(screen.queryByTestId("al-count")).toBeNull();
  });
});
