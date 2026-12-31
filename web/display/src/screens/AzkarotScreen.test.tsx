import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { AzkarotScreen } from "./AzkarotScreen";

const items = [
  { id: 1, hebrew_name: "דוד בן אברהם", transliterated_name: "David ben Avraham", display_name: "David Cohen", is_yahrzeit_today: true },
];

test("renders title and body of first item", () => {
  render(<AzkarotScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-azkarot")).toBeInTheDocument();
  expect(screen.getByText("דוד בן אברהם")).toBeInTheDocument();
  expect(screen.getByText("David Cohen")).toBeInTheDocument();
});
