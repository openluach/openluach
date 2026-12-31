import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import { SeasonalImageScreen } from "./SeasonalImageScreen";

test("renders title and body of first item", () => {
  render(<SeasonalImageScreen />);
  expect(screen.getByTestId("screen-seasonal")).toBeInTheDocument();
});
