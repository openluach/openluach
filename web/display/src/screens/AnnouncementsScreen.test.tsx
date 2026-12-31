import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { AnnouncementsScreen } from "./AnnouncementsScreen";

const items = [
  { id: 1, title: "Kiddoush after davening", body_md: "Sponsored by the Cohen family", priority: "normal" as const, language: "fr", weight: 1, start_at: "2026-05-26T00:00:00Z" },
];

test("renders title and body of first item", () => {
  render(<AnnouncementsScreen items={items as any} index={0} />);
  expect(screen.getByTestId("ann-title")).toHaveTextContent("Kiddoush after davening");
  expect(screen.getByTestId("ann-body")).toHaveTextContent("Sponsored by the Cohen family");
});
