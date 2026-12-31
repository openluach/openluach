import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import i18n from "@/lib/i18n";
import { HebrewDateInput } from "./HebrewDateInput";

vi.mock("@/lib/site", () => ({ useBoardZone: () => "Asia/Jerusalem" }));

beforeEach(async () => { await i18n.changeLanguage("fr"); });

test("avec une heure, rappelle que le soir du 15 Nissan est la veille", () => {
  const { rerender } = render(<HebrewDateInput value="5787-Nisan-15" onChange={() => {}} testId="h" />);
  expect(screen.getByTestId("h-civil")).toHaveTextContent("22");
  expect(screen.queryByTestId("h-eve")).toBeNull();
  rerender(<HebrewDateInput value="5787-Nisan-15" onChange={() => {}} evening testId="h" />);
  expect(screen.getByTestId("h-eve")).toHaveTextContent("21");
});
