import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import { UrgentAlertScreen } from "./UrgentAlertScreen";

const items = [
  { id: 1, message: "URGENCE : Sortez immédiatement", style: "critical" as const, language: "fr", start_at: "2026-05-26T10:00:00Z", expires_at: "2026-05-26T11:00:00Z" },
];

test("renders title and body of first item", () => {
  render(<UrgentAlertScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-urgent")).toBeInTheDocument();
  expect(screen.getByText("URGENCE : Sortez immédiatement")).toBeInTheDocument();
});
