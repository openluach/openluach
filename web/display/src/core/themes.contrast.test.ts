import { expect, test } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/core/themes.ts", "utf8");
const values = (name: string) => Array.from(source.matchAll(new RegExp(`"--${name}": "([^"]+)"`, "g")), (m) => m[1]);
const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

test("« dans 5 min » se lit dans tous les thèmes", () => {
  const ink = values("title-ink");
  const pill = values("title-fg");
  expect(ink).toHaveLength(6);
  ink.forEach((color, i) => {
    expect(color).toMatch(/^#[0-9a-f]{6}$/); // opaque
    const [a, b] = [light(color), light(pill[i])];
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), color).toBeGreaterThan(4.5);
  });
});
