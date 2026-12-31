import { act, render, screen } from "@testing-library/react";
import { test, expect, vi } from "vitest";
import "@/i18n";
import { ShulH } from "./ShulH";
import { ShulV } from "./ShulV";

const base = {
  now: "2026-12-30T19:00:00Z",
  calendar: { gregorian: "2026-12-30T19:00:00Z", hebrew: { year: 5787, month: "Tevet", day: 21 }, parasha: "", daf: { tractate: "x", page: 1 }, omer: { in_omer: false, day: 0 }, tags: [], hiloulot: [] },
  zmanim: { sunrise: "2026-12-30T04:39:00Z", sunset: "2026-12-30T14:44:00Z" },
  alerts: [], announcements: [], halakha: [], holy_window: null,
  prayers: {
    weekday: [{ service: "שחרית", times: ["08:15"] }, { service: "ערבית", times: ["16:44", "20:20"] }],
    shabbat: [{ service: "מנחה ערב שבת", times: ["16:21"] }],
  },
  classes: [{ service: "שיעור", times: ["14:46"] }],
  memorials: [{ name: "פלוני", male: true, hebrew_label: "כה סיון", is_today: false }],
};
const config = { name: "אור חדש", timezone: "Asia/Jerusalem", show_seconds: false } as any;

test("montre les deux colonnes d'offices et un minyan multiple", () => {
  render(<ShulH data={base as any} config={config} />);
  expect(screen.getByText("שחרית")).toBeInTheDocument();
  expect(screen.getByText("מנחה ערב שבת")).toBeInTheDocument();
  expect(screen.getByText("Minyan 1").parentElement).toHaveTextContent("16:44");
  expect(screen.getByText("20:20")).toBeInTheDocument();
});

test("un jour marqué ouvre la rotation du centre", () => {
  render(<ShulH data={{ ...base, day_occasion: { id: "purim", title: "פורים", greeting: "פורים שמח" } } as any} config={config} />);
  expect(screen.getByTestId("occasion")).toHaveTextContent("פורים שמח");
});

test("ne plante pas sans offices ni hazkarot", () => {
  const bare = { ...base, prayers: undefined, memorials: undefined, classes: undefined };
  render(<ShulH data={bare as any} config={config} />);
  expect(screen.getByText("אור חדש")).toBeInTheDocument();
});

test("le gabarit vertical montre les mêmes offices", () => {
  render(<ShulV data={base as any} config={config} />);
  expect(screen.getByText("מנחה ערב שבת")).toBeInTheDocument();
  expect(screen.getByText("20:20")).toBeInTheDocument();
});

test("les événements, parrainages et annonces importantes passent au centre", () => {
  vi.useFakeTimers();
  const data = {
    ...base, memorials: [],
    announcements: [{ id: 1, title: "קידוש", body_md: "אחרי התפילה", priority: "important" }],
    events: [{ id: 1, title: "הרצאה", description_md: "", at_civil_date: "2026-06-10", at_time: "20:00", location_label: "אולם" }],
    sponsors: [{ id: 1, sponsor_label: "משפחה לדוגמה", dedication_md: "לרפואה" }],
  };
  render(<ShulH data={data as any} config={config} />);
  expect(screen.getByText("קידוש")).toBeInTheDocument();
  expect(screen.getByText("Important")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(12000); });
  expect(screen.getByText(/mercredi 10 juin · 20:00 · אולם/)).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(12000); });
  expect(screen.getByText("משפחה לדוגמה")).toBeInTheDocument();
  vi.useRealTimers();
});

test("une alerte simple garde les azkarot, une alerte critique prend tout le centre", () => {
  const alert = (style: string) => ({ ...base, alerts: [{ id: 1, message: "הודעה", style }] });
  const { rerender } = render(<ShulH data={alert("warning") as any} config={config} />);
  expect(screen.getByTestId("alert-ribbon")).toHaveTextContent("הודעה");
  expect(screen.getByText("פלוני")).toBeInTheDocument();
  rerender(<ShulH data={alert("critical") as any} config={config} />);
  expect(screen.getByTestId("screen-urgent")).toHaveTextContent("הודעה");
  expect(screen.queryByText("פלוני")).toBeNull();
});

test("le décompte suit la rotation et disparaît s'il n'y a qu'un écran", () => {
  vi.useFakeTimers();
  const memorials = Array.from({ length: 6 }, (_, i) => ({ ...base.memorials[0], name: `שם ${i}` }));
  const { rerender } = render(<ShulH data={{ ...base, memorials } as any} config={config} />);
  expect(screen.getByTestId("countdown")).toHaveTextContent("12");
  act(() => { vi.advanceTimersByTime(5000); });
  expect(screen.getByTestId("countdown")).toHaveTextContent("7");
  act(() => { vi.advanceTimersByTime(7000); });
  expect(screen.getByText("שם 5")).toBeInTheDocument();
  expect(screen.getByTestId("countdown")).toHaveTextContent("12");
  rerender(<ShulH data={{ ...base, classes: [] } as any} config={config} />);
  expect(screen.queryByTestId("countdown")).toBeNull();
  vi.useRealTimers();
});
