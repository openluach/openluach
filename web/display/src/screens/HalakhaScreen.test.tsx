import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import "@/i18n";
import { HalakhaScreen } from "./HalakhaScreen";

const items = [
  { id: 1, text_md: "On doit réciter le Shema deux fois par jour.", source_label: "Berakhot 2a", language: "fr" },
];

test("renders title and body of first item", () => {
  render(<HalakhaScreen items={items as any} index={0} />);
  expect(screen.getByTestId("screen-halakha")).toBeInTheDocument();
  expect(screen.getByText("On doit réciter le Shema deux fois par jour.")).toBeInTheDocument();
  expect(screen.getByText("Berakhot 2a")).toBeInTheDocument();
});
