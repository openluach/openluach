import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { TfilotScreen } from "./TfilotScreen";

const cal = { gregorian: "2026-05-26T10:00:00Z", hebrew: { year: 5786, month: "Sivan", day: 9 }, parasha: "", daf: { tractate: "x", page: 1 }, omer: { in_omer: false, day: 0 }, tags: [], hiloulot: [] };
test("renders fixed and relative times for weekday", () => {
  render(<TfilotScreen calendar={cal as any} zmanim={{ sunrise: "2026-05-26T05:50:00Z" } as any} tz="UTC" entries={[
    { id: 1, service: "shacharit", day_type: "weekday", time_spec: { kind: "fixed", time: "07:00" } },
    { id: 2, service: "shacharit", day_type: "weekday", time_spec: { kind: "relative", anchor: "netz", offset_min: 30 } },
  ] as any} />);
  expect(screen.getByText(/Chaharit/)).toBeInTheDocument();
});

const week = [{ id: 1, service: "shacharit", day_type: "weekday", time_spec: { kind: "fixed", time: "07:00" } }];
const sunday = { ...cal, gregorian: "2026-05-24T10:00:00Z" };

test("keeps weekday services on Sunday", () => {
  render(<TfilotScreen calendar={sunday as any} zmanim={{} as any} tz="UTC" entries={week as any} />);
  expect(screen.getByText("07:00")).toBeInTheDocument();
});

test("prefers the Sunday time when there is one", () => {
  const entries = [...week, { id: 2, service: "shacharit", day_type: "sunday_only", time_spec: { kind: "fixed", time: "08:00" } }];
  render(<TfilotScreen calendar={sunday as any} zmanim={{} as any} tz="UTC" entries={entries as any} />);
  expect(screen.getByText("08:00")).toBeInTheDocument();
  expect(screen.queryByText("07:00")).toBeNull();
});

test("does not show weekday services on Shabbat", () => {
  render(<TfilotScreen calendar={{ ...cal, tags: ["shabbat"] } as any} zmanim={{} as any} tz="UTC" entries={week as any} />);
  expect(screen.queryByText("07:00")).toBeNull();
});
