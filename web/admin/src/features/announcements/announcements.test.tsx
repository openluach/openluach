import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import * as media from "@/lib/media";
import { BOX, fakeServer, SITE, type Reply } from "@/test-server";
import { problemOf, toDraft, toInput } from "./draft";
import { detailsOf, periodLabel, stateOf } from "./period";
import type { Announcement, AnnouncementInput } from "./useAnnouncements";

const ZONE = "Asia/Jerusalem";
const BLANK: AnnouncementInput = {
  title: "Kiddouch", body_md: "", language: "fr", start_at: "2027-01-05T08:00:00.000Z", end_at: null, priority: "normal", weight: 3,
  image_media_id: null, image_only: false, hebrew_from: null, hebrew_to: null, yearly: false, weekdays: null, hours: null,
  seconds: null, full: false, exclusive: false, hidden: false,
};
const stored = (a: Partial<Announcement>): Announcement => ({ ...BLANK, ...a, id: 3, created_at: "2027-01-01T08:00:00Z", created_by: "box" });
const SHABBAT_HOURS: AnnouncementInput["hours"] = {
  from: { kind: "relative", anchor: "candle_lighting", offset_min: -10 }, to: { kind: "relative", anchor: "nightfall", offset_min: 0 }, from_day: 5, to_day: 6,
};
const at = (iso: string) => Date.parse(iso);

beforeEach(async () => { vi.restoreAllMocks(); await i18n.changeLanguage("fr"); });

describe("ne rien perdre", () => {
  it.each<[string, Partial<AnnouncementInput>]>([
    ["simple", {}],
    ["image, chaque année", { image_media_id: 7, image_only: true, yearly: true, end_at: "2027-01-08T08:00:00.000Z", weekdays: [1, 4], seconds: 20, full: true, hidden: true }],
    ["hébraïque et hebdomadaire", { hebrew_from: "5787-Nisan-1", hebrew_to: "5787-Nisan-20", end_at: "2027-02-01T08:00:00.000Z", hours: SHABBAT_HOURS, exclusive: true }],
    ["heures", { hours: { from: { kind: "fixed", time: "20:00" }, to: { kind: "relative", anchor: "chatzot_night", offset_min: 15 }, from_day: null, to_day: null } }],
  ])("%s", (_, change) => {
    const a = stored(change);
    const draft = toDraft(a, "he", ZONE);
    expect(problemOf(draft, ZONE, a)).toBeNull();
    expect(toInput(draft, ZONE, a)).toStrictEqual({ ...BLANK, ...change });
  });

  it("lit une ancienne annonce", () => {
    const { title, body_md, language, start_at, end_at, priority, weight } = BLANK;
    const old = { title, body_md, language, start_at, end_at, priority, weight, id: 1, created_at: "", created_by: "" } as Announcement;
    const draft = toDraft(old, "he", ZONE);
    expect(toInput(draft, ZONE, old)).toStrictEqual(BLANK);
  });
});

it("refuse avant l'envoi ce que la box refuserait", () => {
  const problem = (a: Partial<Announcement>) => problemOf(toDraft(stored(a), "fr", ZONE), ZONE, stored(a))?.key ?? null;
  expect(problem({ yearly: true })).toBe("errors.yearly_end");
  expect(problem({ yearly: true, end_at: "2028-01-05T08:00:00Z" })).toBe("errors.yearly_long"); // 365 jours
  expect(problem({ yearly: true, end_at: "2028-01-04T08:00:00Z" })).toBeNull();
  expect(problem({ end_at: "2027-01-05T08:00:00Z" })).toBe("errors.end_before_start");
  expect(problem({ hebrew_from: "5787-Nisan-1", hebrew_to: "Nisan-3" })).toBe("errors.hebrew_years");
  const eight = { kind: "fixed", time: "08:00" } as const;
  expect(problem({ hours: { from: eight, to: eight } })).toBe("errors.same_hours");
  expect(problem({ hours: { from: eight, to: eight, from_day: 0, to_day: 3 } })).toBeNull();
  expect(problem({ hours: { from: eight, to: { kind: "fixed" } } })).toBe("errors.required");
});

describe("état et période", () => {
  const state = (a: Partial<Announcement>, now: string) => stateOf(stored(a), at(now), ZONE);
  it("dates civiles", () => {
    expect(state({}, "2027-01-05T07:59:00Z")).toBe("upcoming");
    expect(state({}, "2030-01-05T07:59:00Z")).toBe("current");
    expect(state({ end_at: "2027-01-06T08:00:00Z" }, "2027-01-06T08:00:00Z")).toBe("past");
    expect(state({ hidden: true }, "2027-01-05T09:00:00Z")).toBe("draft");
  });
  it("chaque année, à cheval sur le 1er janvier, jamais avant la première", () => {
    const a = { yearly: true, start_at: "2026-12-30T08:00:00Z", end_at: "2027-01-03T08:00:00Z" };
    expect(state(a, "2025-12-31T08:00:00Z")).toBe("upcoming");
    expect(state(a, "2020-12-31T08:00:00Z")).toBe("upcoming");
    expect(state(a, "2027-01-02T08:00:00Z")).toBe("current");
    expect(state(a, "2027-06-01T08:00:00Z")).toBe("upcoming");
    expect(state(a, "2031-01-02T08:00:00Z")).toBe("current");
  });
  it("un 29 février revient le 28", () => {
    const a = { yearly: true, start_at: "2028-02-29T08:00:00Z", end_at: "2028-03-02T08:00:00Z" };
    expect(state(a, "2029-02-28T09:00:00Z")).toBe("current");
  });
  it("dates hébraïques : de la veille au soir au dernier jour, même d'Eloul à Tichri", () => {
    const pesach = { hebrew_from: "5787-Nisan-15", hebrew_to: "5787-Nisan-21" };
    expect(state(pesach, "2027-04-21T12:00:00Z")).toBe("upcoming");
    expect(state(pesach, "2027-04-21T18:00:00Z")).toBe("current");
    expect(state(pesach, "2027-04-28T12:00:00Z")).toBe("current");
    expect(state(pesach, "2027-04-28T18:00:00Z")).toBe("past");
    const elul = { hebrew_from: "Elul-1", hebrew_to: "Tishrei-10" };
    expect(state(elul, "2027-10-05T12:00:00Z")).toBe("current"); // 4 Tichri 5788
    expect(state(elul, "2027-10-20T12:00:00Z")).toBe("upcoming");
  });
  it("se lisent en clair", () => {
    expect(periodLabel(stored({}), i18n.t, "fr", ZONE)).toMatch(/^À partir du 5 janv\. 2027/);
    expect(periodLabel(stored({ yearly: true, end_at: "2027-01-08T08:00:00Z" }), i18n.t, "fr", ZONE)).toMatch(/^5 janvier.*→ 8 janvier.*\(chaque année\)$/);
    expect(periodLabel(stored({ hebrew_from: "Nisan-15", hebrew_to: "Nisan-21" }), i18n.t, "fr", ZONE)).toBe("du 15 Nissan au 21 Nissan (chaque année)");
    expect(detailsOf(stored({ hours: SHABBAT_HOURS, exclusive: true }), i18n.t)).toEqual([
      "vendredi, 10 min avant : Allumage des bougies, ce jour-là → Chabbat, Sortie des étoiles", "Message seul à l'écran",
    ]);
  });
});

const el = (id: string) => screen.getByTestId(`ann-${id}`);
const choose = (id: string, value: string) => fireEvent.change(el(id), { target: { value } });
function page(items: Announcement[], more: Parameters<typeof fakeServer>[0] = {}) {
  window.history.replaceState(null, "", "/admin/content/announcements");
  const server = fakeServer({ ...BOX, "GET /api/admin/announcements": [200, { items, total: items.length }], "POST /api/admin/announcements": (b) => [201, { ...b, id: 9 }], ...more });
  render(<App />);
  const posted = async () => {
    fireEvent.click(el("save"));
    await waitFor(() => expect(screen.queryByTestId("ann-form")).toBeNull());
    return server.calls.filter((c) => c.method === "POST" && c.path.endsWith("announcements")).at(-1)?.body;
  };
  return { server, posted };
}

describe("formulaire", () => {
  it("image : envoyée telle quelle, montrée, seule à l'écran, puis retirée", async () => {
    vi.spyOn(media, "prepareImage").mockResolvedValue(new NodeBlob(["jpeg"], { type: "image/jpeg" }) as unknown as Blob);
    let answer: (r: Reply) => void = () => {};
    const { server, posted } = page([], { "POST /api/admin/media": () => new Promise<Reply>((r) => { answer = r; }) });
    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    choose("title", "Affiche");
    const pick = (id: string) => fireEvent.change(el(id), { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
    pick("image-file");
    expect(el("save")).toBeDisabled(); // enregistrer maintenant oublierait l'image
    await waitFor(() => expect(server.calls.find((c) => c.path.endsWith("media"))?.body).toEqual({ type: "image/jpeg", text: "jpeg" }));
    answer([201, { id: 7 }]);
    expect(await screen.findByTestId("ann-image-preview")).toHaveAttribute("src", "/api/media/7");
    fireEvent.click(el("image-only"));

    pick("image-camera");
    await waitFor(() => expect(server.calls.filter((c) => c.path.endsWith("media"))).toHaveLength(2));
    answer([413, { error: "too_large" }]);
    expect(await screen.findByTestId("ann-image-error")).toHaveTextContent(i18n.t("media.too_large"));
    expect(el("image-preview")).toHaveAttribute("src", "/api/media/7"); // l'ancienne reste
    expect(await posted()).toMatchObject({ title: "Affiche", image_media_id: 7, image_only: true });

    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    expect(screen.queryByTestId("ann-image-only")).toBeNull();
  });

  it("dates hébraïques, chaque Chabbat, message seul", async () => {
    const { posted } = page([]);
    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    choose("title", "Silence");
    expect(el("more")).not.toHaveAttribute("open");
    choose("dates", "hebrew");
    choose("heb-from-month", "Elul");
    choose("heb-from-day", "1");
    choose("heb-to-day", "29");
    fireEvent.click(el("weekday-3"));
    choose("daily", "weekly");
    expect(screen.queryByTestId("ann-weekday-3")).toBeNull();
    fireEvent.click(el("exclusive"));
    expect(el("exclusive-warning")).toBeInTheDocument();
    expect(await posted()).toMatchObject({
      hebrew_from: "Elul-1", hebrew_to: "Elul-29", weekdays: null, exclusive: true,
      hours: { from: { kind: "relative", anchor: "candle_lighting", offset_min: 0 }, to: { kind: "relative", anchor: "nightfall", offset_min: 0 }, from_day: 5, to_day: 6 },
    });
  });

  it("prévient si l'annonce ne passera nulle part", async () => {
    const layout = { ...SITE.layout, left: "announcements" as const, screens: SITE.layout.screens.map((s) => ({ ...s, on: s.type !== "announcements" })) };
    page([], { "GET /api/admin/site": [200, { ...SITE, layout }] });
    fireEvent.click(await screen.findByTestId("ann-new-btn"));
    expect(screen.queryByTestId("ann-unseen")).toBeNull(); // le panneau suffit
    fireEvent.click(el("full"));
    expect(el("unseen")).toBeInTheDocument();
    fireEvent.click(el("exclusive"));
    expect(screen.queryByTestId("ann-unseen")).toBeNull();
  });
});

it("liste : miniature, état, filtre, et duplication sans toucher à l'originale", async () => {
  const { server, posted } = page([
    stored({ id: 1, title: "Passée", start_at: "2020-01-01T08:00:00Z", end_at: "2020-01-02T08:00:00Z", image_media_id: 7 }),
    { ...stored({ title: "En cours", start_at: "2020-01-01T08:00:00Z", weight: 5 }), id: 2 },
  ].map((a, i) => ({ ...a, id: i + 1 })));
  expect(await screen.findByTestId("ann-thumb-1")).toHaveAttribute("src", "/api/media/7");
  expect(el("state-1")).toHaveTextContent("Terminée");
  expect(el("state-2")).toHaveTextContent("En cours");
  fireEvent.click(el("current"));
  expect(screen.queryByTestId("ann-row-1")).toBeNull();
  fireEvent.click(el("copy-2"));
  expect(el("title")).toHaveValue("En cours");
  expect(await posted()).toMatchObject({ title: "En cours", weight: 5, start_at: "2020-01-01T08:00:00.000Z" });
  expect(server.calls.some((c) => c.method === "PATCH")).toBe(false);
  expect(await screen.findByTestId("ann-row-1")).toBeInTheDocument();
});
