import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import { HolyTimesScreen } from "./HolyTimesScreen";

test("shows the times in the synagogue time zone", () => {
  render(<HolyTimesScreen tz="Asia/Jerusalem" window={{
    title: "פרשת שמות", starts_at: "2027-01-01T16:06:00+02:00", ends_at: "2027-01-02T17:27:00+02:00",
    times: [
      { kind: "candle_lighting", label: "הדלקת נרות", day_label: "שישי", at: "2027-01-01T14:06:00Z" },
      { kind: "havdalah", label: "הבדלה", day_label: "שבת", at: "2027-01-02T15:27:00Z" },
    ],
  }} />);
  expect(screen.getByText("16:06")).toBeInTheDocument();
  expect(screen.getByText("17:27")).toBeInTheDocument();
});
