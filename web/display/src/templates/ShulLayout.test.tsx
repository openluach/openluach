import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import i18n from "@/i18n";
import { DEFAULT_LAYOUT, type LayoutConfig, type LayoutScreen, type ScreenType } from "@/core/layout";
import { ShulH } from "./ShulH";
import { ShulV } from "./ShulV";

const data = {
  now: "2026-12-30T19:00:00Z",
  calendar: { gregorian: "2026-12-30T19:00:00Z", hebrew: { year: 5787, month: "Tevet", day: 21 }, parasha: "", daf: { tractate: "x", page: 1 }, omer: { in_omer: false, day: 0 }, tags: [], hiloulot: [] },
  zmanim: { sunrise: "2026-12-30T04:39:00Z", sunset: "2026-12-30T14:44:00Z" },
  prayers: { weekday: [{ service: "שחרית", times: ["08:15"] }], shabbat: [{ service: "מנחה", times: ["16:21"] }] },
  memorials: [{ name: "פלוני", male: true, hebrew_label: "כה סיון", is_today: false }],
  announcements: [{ id: 1, title: "קידוש", body_md: "", priority: "normal" }],
  alerts: [],
};
const config = (layout: Partial<LayoutConfig> = {}) =>
  ({ name: "בית", timezone: "Asia/Jerusalem", show_seconds: false, layout: { ...DEFAULT_LAYOUT, ...layout } }) as any;
const screens = (...types: ScreenType[]): LayoutScreen[] => types.map((type) => ({ type, on: true, seconds: 10, full: false }));
const show = (layout: Partial<LayoutConfig>, d: object = data) => render(<ShulH data={d as any} config={config(layout)} />);
const wait = (seconds: number) => act(() => { vi.advanceTimersByTime(seconds * 1000); });
/** Sans l'écran qui finit de disparaître. */
const count = (id: string) => screen.queryAllByTestId(id).filter((el) => !el.closest(".leaving")).length;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(async () => { vi.useRealTimers(); await i18n.changeLanguage("fr"); });

test("un contenu fixe n'est pas répété, et revient dans la rotation s'il quitte sa zone", () => {
  const list = { screens: screens("weekday", "memorials") };
  const { rerender } = show(list);
  expect(count("prayers-column")).toBe(2);
  expect(count("memorial-wall")).toBe(1);
  expect(count("countdown")).toBe(0);
  rerender(<ShulH data={data as any} config={config({ ...list, right: "none" })} />);
  expect(screen.queryByTestId("zone-weekday")).toBeNull();
  wait(10);
  expect(screen.getByText("שחרית")).toBeInTheDocument();
});

test("en plein écran, tout tourne sans panneaux et chaque écran garde sa durée", () => {
  const list = screens("weekday", "memorials", "announcements");
  list[1].seconds = 30;
  show({ mode: "full", screens: list });
  expect(count("key-times") + count("day-times-strip") + count("zone-shabbat")).toBe(0);
  expect(screen.getByText("שחרית")).toBeInTheDocument();
  expect(screen.getByTestId("countdown")).toHaveTextContent("10");
  wait(10);
  expect(count("memorial-wall")).toBe(1);
  expect(count("prayers-column")).toBe(0);
  expect(screen.getByTestId("countdown")).toHaveTextContent("30");
  wait(29);
  expect(count("memorial-wall")).toBe(1);
  wait(1);
  expect(screen.getByText("קידוש")).toBeInTheDocument();
  wait(10);
  expect(screen.getByText("שחרית")).toBeInTheDocument();
});

test("en mixte, un écran « en grand » remplace les panneaux puis les rend", () => {
  const list = screens("memorials", "announcements");
  list[1].full = true;
  show({ mode: "mixed", screens: list });
  expect(count("zone-weekday")).toBe(1);
  wait(10);
  expect(screen.getByText("קידוש")).toBeInTheDocument();
  expect(count("zone-weekday") + count("day-times-strip")).toBe(0);
  wait(10);
  expect(count("zone-weekday")).toBe(1);
});

test("des données relues ne coupent pas l'écran en cours ; une annonce finie laisse sa place", () => {
  const list = { mode: "full" as const, screens: screens("weekday", "announcements", "memorials") };
  const { rerender } = show(list);
  wait(10); // la minuterie suivante part après l'affichage
  wait(6);
  rerender(<ShulH data={{ ...data, day_occasion: null } as any} config={config(list)} />);
  expect(screen.getByTestId("countdown")).toHaveTextContent("4");
  rerender(<ShulH data={{ ...data, announcements: [] } as any} config={config(list)} />);
  expect(count("memorial-wall")).toBe(1);
  expect(screen.getByTestId("countdown")).toHaveTextContent("10");
});

test("une alerte critique met la rotation en pause", () => {
  const list = { mode: "full" as const, screens: screens("weekday", "memorials") };
  const { rerender } = show(list);
  wait(6);
  rerender(<ShulH data={{ ...data, alerts: [{ id: 1, message: "אזהרה", style: "critical" }] } as any} config={config(list)} />);
  expect(screen.getByTestId("screen-urgent")).toBeInTheDocument();
  wait(60);
  rerender(<ShulH data={data as any} config={config(list)} />);
  expect(screen.getByText("שחרית")).toBeInTheDocument();
  expect(screen.getByTestId("countdown")).toHaveTextContent("10");
  wait(10);
  expect(count("memorial-wall")).toBe(1);
});

test("un panneau vide disparaît, et l'horloge se masque", () => {
  show({ right: "announcements", bottom: "holy_times", countdown: false, screens: screens("weekday", "memorials") }, { ...data, announcements: [] });
  expect(count("zone-announcements") + count("holy-times-strip") + count("countdown")).toBe(0);
  expect(count("zone-shabbat")).toBe(1);
});

test("la droite reste à droite dans toutes les langues", async () => {
  const order = () => screen.queryAllByTestId(/^zone-/).map((el) => el.getAttribute("data-testid"));
  const { unmount } = show({});
  expect(order()).toEqual(["zone-shabbat", "zone-weekday"]);
  unmount();
  await i18n.changeLanguage("he");
  render(<ShulV data={data as any} config={config()} />);
  expect(order()).toEqual(["zone-weekday", "zone-shabbat"]);
});

test("le prochain office est annoncé et surligné, puis cède la place au suivant", () => {
  vi.setSystemTime(new Date("2027-01-06T06:00:00Z"));
  const next_services = [
    { list: "weekday", service: "שחרית", index: 0, at: "2027-01-06T06:15:00Z" },
    { list: "shabbat", service: "מנחה", index: 0, at: "2027-01-06T14:21:00Z" },
  ];
  const marked = () => document.querySelector(".prayer-row.next")?.textContent;
  const { rerender } = show({}, { ...data, next_services });
  expect(screen.getByTestId("next-service")).toHaveTextContent("dans 15 min");
  expect(marked()).toBe("שחרית08:15");
  wait(15 * 60);
  expect(screen.getByTestId("next-service")).toHaveTextContent("Maintenant");
  wait(5 * 60);
  expect(screen.getByTestId("next-service")).toHaveTextContent("dans 8 h 01");
  expect(marked()).toBe("מנחה16:21");
  rerender(<ShulH data={{ ...data, next_services } as any} config={config({ next_service: false })} />);
  expect(count("next-service")).toBe(0);
  expect(marked()).toBeUndefined();
});

test("les horaires de fête passent en alternance avec ceux de Chabbat, avec précision et sans heure", () => {
  const holiday = { code: 16, title: "פסח", day_label: "יום חמישי", lines: [
    { service: "מנחה ערב חג", times: ["13:15"] }, { service: "מנחה ערב חג", times: ["18:30"], note: "אולם · 45 דק׳" }, { service: "תיקון", times: [] },
  ] };
  const next_services = [{ list: "weekday", code: 16, service: "מנחה ערב חג", index: 0, time: "18:30", at: "2027-04-21T15:30:00Z" }];
  vi.setSystemTime(new Date("2027-04-21T12:00:00Z"));
  show({}, { ...data, prayers: { ...data.prayers, holidays: [holiday] }, next_services });
  const zone = () => screen.getByTestId("zone-shabbat");
  const titles = () => Array.from(zone().querySelectorAll(".panel-title")).filter((el) => !el.closest(".leaving")).map((el) => el.textContent);
  expect(titles()).toEqual(["פסח"]);
  expect(zone()).toHaveTextContent("אולם · 45 דק׳");
  expect(zone()).toHaveTextContent("תיקון");
  const marked = zone().querySelectorAll(".prayer-row.next");
  expect(marked).toHaveLength(1);
  expect(marked[0]).toHaveTextContent("18:30");
  wait(13);
  expect(titles()).not.toEqual(["פסח"]);
});

const notice = (id: number, more: object) => ({ id, title: `annonce ${id}`, body_md: "", priority: "normal", ...more });
const shown = () => Array.from(document.querySelectorAll(".shul-slides .notice")).filter((el) => !el.closest(".leaving"));

test("une affiche remplit l'écran à son tour, avec sa propre durée, et le texte la remplace si l'image manque", () => {
  show({ screens: screens("announcements") }, { ...data, announcements: [
    notice(1, { image_media_id: 7, image_only: true, full: true, seconds: 20 }), notice(2, {}),
  ] });
  const image = () => shown()[0].querySelector("img");
  expect(image()).toHaveAttribute("src", "/api/media/7");
  expect(count("zone-weekday")).toBe(0);
  wait(15);
  expect(image()).not.toBeNull();
  wait(6);
  expect(shown()[0]).toHaveTextContent("annonce 2");
  expect(count("zone-weekday")).toBe(1);
  wait(11);
  fireEvent.error(image()!);
  expect(shown()[0]).toHaveTextContent("annonce 1");
});

test("un message seul à l'écran remplace tout, sauf l'heure", () => {
  show({ right: "announcements", screens: screens("memorials", "announcements") }, { ...data, announcements: [notice(1, {}), notice(2, { exclusive: true })],
    next_services: [{ list: "weekday", service: "שחרית", index: 0, at: new Date(Date.now() + 3_600_000).toISOString() }] });
  expect(count("next-service")).toBe(0);
  for (let i = 0; i < 4; i++) {
    expect(shown().map((el) => el.textContent)).toEqual([expect.stringContaining("annonce 2")]);
    expect(count("memorial-wall")).toBe(0);
    expect(count("zone-announcements")).toBe(0);
    wait(10);
  }
});

test("une annonce en grand ne se répète pas dans son panneau", () => {
  show({ right: "announcements", screens: screens("memorials", "announcements") }, { ...data, announcements: [notice(1, {}), notice(2, { full: true })] });
  expect(screen.getByTestId("zone-announcements")).toHaveTextContent("annonce 1");
  expect(screen.getByTestId("zone-announcements")).not.toHaveTextContent("annonce 2");
  wait(11);
  expect(shown()[0]).toHaveTextContent("annonce 2");
});

test("les cours passent en rotation, par pages, ou restent dans leur panneau", () => {
  const classes = Array.from({ length: 6 }, (_, i) => ({ service: `cours ${i}`, times: ["20:00"], note: "רב כהן", day_label: "mardi", is_today: i === 0 }));
  show({ screens: screens("classes") }, { ...data, classes });
  const list = screen.getByTestId("classes-list");
  expect(list).toHaveTextContent("cours 0");
  expect(list).toHaveTextContent("רב כהן");
  expect(list).toHaveTextContent("mardi");
  expect(list).not.toHaveTextContent("cours 5");
  cleanup();
  show({ right: "classes", screens: screens("classes", "memorials") }, { ...data, classes });
  expect(screen.getByTestId("zone-classes")).toHaveTextContent("cours 3");
  expect(count("memorial-wall")).toBe(1);
});

const chosen = (...keys: string[]) => ({ ...data, day_times: keys.map((key, i) => ({ key, label: `L-${key}`, at: `2026-12-30T${String(4 + (i % 12)).padStart(2, "0")}:00:00Z` })) });

test("seuls les horaires choisis sont affichés, les principaux en grand", () => {
  show({ bottom: "day_times" }, chosen("alot_90", "sunrise_visible", "chatzot", "sunset"));
  expect(screen.getByTestId("key-times")).toHaveTextContent(/L-sunrise_visible.*L-sunset/);
  expect(screen.getByTestId("day-times-strip")).toHaveTextContent(/L-alot_90.*L-chatzot/);
  expect(screen.getByTestId("day-times-strip")).not.toHaveTextContent("L-sun");
});

test("sans lever, coucher ni étoiles, pas de cadre vide", () => {
  show({ bottom: "day_times" }, chosen("chatzot"));
  expect(screen.queryByTestId("key-times")).toBeNull();
  expect(screen.getByTestId("day-times-strip")).toHaveTextContent("L-chatzot");
});

test("trop d'horaires pour une page passent en plusieurs, de tailles voisines", () => {
  show({ bottom: "day_times", right: "day_times", left: "none", screens: screens("memorials") }, chosen(...Array.from({ length: 17 }, (_, i) => `k${i}`)));
  expect(screen.getByTestId("day-times-strip")).toHaveTextContent("L-k8");
  expect(screen.getByTestId("day-times-strip")).not.toHaveTextContent("L-k9");
  expect(screen.getByTestId("day-times-panel")).toHaveTextContent("1/2");
  wait(12);
  expect(screen.getAllByTestId("day-times-strip").some((el) => el.textContent?.includes("L-k16"))).toBe(true);
});

const countdown = (over: object = {}) => ({ key: "shma_mga", title: "Chema", opinion: "MA", at: "2026-12-31T06:35:00Z", starts_at: "2026-12-31T06:25:00Z", holds_at: "2026-12-31T06:30:00Z", ends_at: "2026-12-31T06:39:00Z", full: true, ...over });

test("le compte à rebours entre dans la rotation, reste seul, puis rend l'écran", () => {
  vi.setSystemTime(new Date("2026-12-31T06:24:58Z"));
  show({ screens: screens("memorials") }, { ...data, countdowns: [countdown()] });
  expect(count("countdown-shma_mga")).toBe(0);
  wait(3);
  expect(count("memorial-wall")).toBe(1); // l'écran en cours finit son temps
  wait(10);
  expect(count("countdown-shma_mga")).toBe(1);
  expect(count("zone-weekday")).toBe(0);
  wait(16);
  expect(count("memorial-wall")).toBe(1);
  act(() => { vi.setSystemTime(new Date("2026-12-31T06:33:54Z")); });
  wait(1);
  expect(screen.getByTestId("countdown-shma_mga")).toHaveTextContent("1:05");
  wait(40);
  expect(count("countdown-shma_mga")).toBe(1);
  wait(26);
  expect(screen.getByTestId("countdown-shma_mga")).toHaveTextContent("L'heure est passée");
  act(() => { vi.setSystemTime(new Date("2026-12-31T06:39:00Z")); });
  wait(2);
  expect(count("countdown-shma_mga")).toBe(0);
  expect(count("zone-weekday")).toBe(1);
});

test("au centre, il laisse les panneaux ; il passe avant un message affiché seul", () => {
  vi.setSystemTime(new Date("2026-12-31T06:31:00Z"));
  show({}, { ...data, countdowns: [countdown({ full: false })], announcements: [{ id: 1, title: "seul", body_md: "", priority: "normal", exclusive: true }] });
  expect(count("countdown-shma_mga")).toBe(1);
  expect(count("zone-weekday")).toBe(1);
  expect(screen.queryByText("seul")).toBeNull();
});

test("le logo n'est affiché que s'il y en a un", () => {
  const { rerender } = show({});
  expect(screen.queryByTestId("site-logo")).toBeNull();
  rerender(<ShulH data={data as any} config={{ ...config(), logo_url: "/api/media/5" }} />);
  expect(screen.getByTestId("site-logo")).toHaveAttribute("src", "/api/media/5");
});
