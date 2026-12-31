import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n";
import { ShabbatView } from "./ShabbatView";

describe("ShabbatView", () => {
  it("shows parasha and havdalah time", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <ShabbatView
          parasha="Parashat Behaalotcha"
          candleLighting="2026-05-29T18:20:00Z"
          havdalah="2026-05-30T19:50:00Z"
          tz="Asia/Jerusalem"
        />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Parashat Behaalotcha/)).toBeDefined();
    expect(screen.getByText(/21:20/)).toBeDefined();
    expect(screen.getByText(/22:50/)).toBeDefined();
  });
});
