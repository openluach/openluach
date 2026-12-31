import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { HiloulotScreen } from "./HiloulotScreen";

const items = [
  { name: "Rabbi Shimon Bar Yochai", hebrew_name: "רבי שמעון בר יוחאי" },
];

test("renders title and body of first item", () => {
  render(<HiloulotScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-hiloulot")).toBeInTheDocument();
  expect(screen.getByText("Rabbi Shimon Bar Yochai")).toBeInTheDocument();
  expect(screen.getByText("רבי שמעון בר יוחאי")).toBeInTheDocument();
});
