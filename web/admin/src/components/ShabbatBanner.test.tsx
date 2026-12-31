import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "@/lib/i18n";
import { ShabbatBanner } from "./ShabbatBanner";

describe("ShabbatBanner", () => {
  beforeEach(() => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ state: "active" }), { status: 200 })) as typeof fetch;
  });

  it("renders the warning when state is active", async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <ShabbatBanner />
      </I18nextProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("shabbat-banner")).toBeDefined();
    });
  });

  it("does not render when state is normal", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ state: "normal" }), { status: 200 })) as typeof fetch;
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <ShabbatBanner />
      </I18nextProvider>,
    );
    await waitFor(() => {
      expect(container.querySelector('[data-testid="shabbat-banner"]')).toBeNull();
    });
  });
});
