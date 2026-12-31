import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { SponsorScreen } from "./SponsorScreen";

const items = [
  { id: 1, sponsor_label: "Famille Levy", dedication_md: "En mémoire de David ben Avraham" },
];

test("renders title and body of first item", () => {
  render(<SponsorScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-sponsor")).toBeInTheDocument();
  expect(screen.getByText("Famille Levy")).toBeInTheDocument();
  expect(screen.getByText("En mémoire de David ben Avraham")).toBeInTheDocument();
});
