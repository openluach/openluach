import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { HeaderZone } from "./HeaderZone";

const data = {
  calendar: {
    gregorian: "2026-05-26T12:00:00Z",
    hebrew: { year: 5786, month: "Sivan", day: 9 },
    parasha: "Naso",
    daf: { tractate: "Beitza", page: 17 },
    omer: { in_omer: false, day: 0 },
    tags: [],
    hiloulot: [],
  },
  zmanim: {} as any,
  siteName: "Beth Ya'akov",
  logoUrl: null,
  showSeconds: true,
};

describe("HeaderZone", () => {
  it("shows site name, hebrew date, parasha, daf", () => {
    render(<HeaderZone {...data} />);
    expect(screen.getByTestId("site-name")).toHaveTextContent("Beth Ya'akov");
    expect(screen.getByTestId("hebrew-date")).toHaveTextContent("9 Sivan 5786");
    expect(screen.getByTestId("parasha")).toHaveTextContent("Naso");
    expect(screen.getByTestId("daf")).toHaveTextContent(/Beitza\s*17/);
    expect(screen.getByTestId("clock")).toBeInTheDocument();
  });
});
