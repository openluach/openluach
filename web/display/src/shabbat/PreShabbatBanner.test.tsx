import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n";
import { PreShabbatBanner } from "./PreShabbatBanner";

describe("PreShabbatBanner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-29T21:18:00+02:00")); // 2 min before 21:20
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows seconds-precision countdown to candle lighting", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <PreShabbatBanner candleLighting="2026-05-29T21:20:00+02:00" />
      </I18nextProvider>,
    );
    expect(screen.getByTestId("pre-shabbat-banner").textContent).toMatch(/2:00|02:00/);

    act(() => {
      vi.advanceTimersByTime(60_000); // 1 minute later
    });
    expect(screen.getByTestId("pre-shabbat-banner").textContent).toMatch(/1:00|01:00/);
  });
});
