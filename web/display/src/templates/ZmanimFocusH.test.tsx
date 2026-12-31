import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { ZmanimFocusH } from "./ZmanimFocusH";

const minimalData: any = {
  now: "2026-05-26T10:00:00Z",
  calendar: { gregorian: "2026-05-26T10:00:00Z", hebrew: { year: 5786, month: "Sivan", day: 9 }, parasha: "Naso", daf: { tractate: "Beitza", page: 17 }, omer: { in_omer: false, day: 0 }, tags: [], hiloulot: [] },
  zmanim: {}, theme: { mood: "default", accent_color: "#fff", background_data_url: "" },
  announcements: [{ id: 1, title: "Shalom", body_md: "y", language: "fr", start_at: "", priority: "normal", weight: 3 }],
  events: [], sponsors: [], halakha: [], alerts: [], azkarot: [], hiloulot: [], prayer_schedule: [], screens: [],
};
const minimalConfig: any = { name: "Beth Shalom", latitude: 48.85, longitude: 2.35, elevation_m: 0, timezone: "Europe/Paris", primary_language: "fr", active_template_h: "zmanim_focus_h", active_template_v: "classic_v", show_seconds: false, shabbat_mode: "static_frozen", candle_lighting_offset_min: 18, havdalah_opinion: "tset_3_stars", logo_url: null, secondary_language: null };

test("ZmanimFocusH renders headers and slots", () => {
  render(<ZmanimFocusH data={minimalData} config={minimalConfig} />);
  expect(screen.getByTestId("site-name")).toHaveTextContent("Beth Shalom");
  expect(screen.getByTestId("hebrew-date")).toBeInTheDocument();
});
