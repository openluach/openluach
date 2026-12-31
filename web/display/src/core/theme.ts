// web/display/src/core/theme.ts
import type { ThemePayload } from "./types";

export function applyTheme(t: ThemePayload): void {
  const root = document.documentElement;
  root.style.setProperty("--accent", t.accent_color);
  if (t.background_data_url) {
    root.style.setProperty("--background-image", `url("${t.background_data_url}")`);
  } else {
    root.style.removeProperty("--background-image");
  }
  root.setAttribute("data-mood", t.mood);
}
