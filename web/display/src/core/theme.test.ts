import { describe, it, expect, beforeEach } from "vitest";
import { applyTheme } from "./theme";

describe("applyTheme", () => {
  beforeEach(() => {
    document.documentElement.style.cssText = "";
  });
  it("sets --accent and --background-image CSS variables", () => {
    applyTheme({ mood: "chanukah", accent_color: "#f6c45e", background_data_url: "data:image/png;base64,AAAA" });
    expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#f6c45e");
    expect(document.documentElement.style.getPropertyValue("--background-image")).toContain("data:image/png;base64,AAAA");
  });
});
