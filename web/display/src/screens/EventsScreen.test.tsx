import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { EventsScreen } from "./EventsScreen";

const items = [
  { id: 1, title: "Cha'abouot Celebration", description_md: "Come celebrate with us", at_civil_date: "2026-06-10", at_time: "20:00", location_label: "Main Hall", language: "fr" },
];

test("renders title and body of first item", () => {
  render(<EventsScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-events")).toBeInTheDocument();
  expect(screen.getByText("Cha'abouot Celebration")).toBeInTheDocument();
  expect(screen.getByText("Come celebrate with us")).toBeInTheDocument();
});
