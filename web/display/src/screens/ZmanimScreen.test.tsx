import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import "@/i18n";
import { ZmanimScreen } from "./ZmanimScreen";

const zm = {
  date: "2026-05-26T00:00:00Z",
  sunrise: "2026-05-26T05:50:00Z",
  sof_zman_shma_gra: "2026-05-26T08:30:00Z",
  chatzot: "2026-05-26T11:51:00Z",
  sunset: "2026-05-26T19:52:00Z",
};

describe("ZmanimScreen", () => {
  it("renders labeled times for present fields", () => {
    render(<ZmanimScreen zmanim={zm as any} tz="Europe/Paris" />);
    expect(screen.getByTestId("zmanim-list")).toBeInTheDocument();
    // We don't assert exact times (TZ-dependent) — just that labels render.
    expect(screen.getByText(/Lever/)).toBeInTheDocument();
  });
});
