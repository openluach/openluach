import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useDisplayData } from "./useDisplayData";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/api/display/config")) {
      return {
        ok: true,
        json: async () => ({
          name: "Test",
          latitude: 48.85, longitude: 2.35, elevation_m: 0,
          timezone: "Europe/Paris", primary_language: "fr",
          active_template_h: "classic_h", active_template_v: "classic_v",
          show_seconds: false, shabbat_mode: "static_frozen",
          candle_lighting_offset_min: 18, havdalah_opinion: "tset_3_stars",
        }),
      };
    }
    if (url.includes("/api/display/data")) {
      return {
        ok: true,
        json: async () => ({
          calendar: { hebrew: { year: 5786, month: "Sivan", day: 9 }, parasha: "", daf: { tractate: "x", page: 1 }, omer: { in_omer: false, day: 0 }, tags: [], hiloulot: [], gregorian: "" },
          zmanim: {}, theme: { mood: "default", accent_color: "#fff", background_data_url: "" },
          announcements: [], events: [], sponsors: [], halakha: [], alerts: [], azkarot: [], hiloulot: [], prayer_schedule: [], screens: [],
          now: "2026-05-26T10:00:00Z",
        }),
      };
    }
    throw new Error("unexpected URL " + url);
  }));
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("useDisplayData", () => {
  it("loads config + data on mount", async () => {
    const { result } = renderHook(() => useDisplayData({ wsURL: null }));
    await waitFor(() => expect(result.current.config?.name).toBe("Test"));
    await waitFor(() => expect(result.current.data?.calendar.hebrew.month).toBe("Sivan"));
  });
});
