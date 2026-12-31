import { expect, test } from "vitest";
import { splitText } from "./splitText";

test("un texte court reste entier, un long est coupé sans rien perdre", () => {
  expect(splitText("court", 100)).toEqual(["court"]);
  expect(splitText("", 100)).toEqual([""]);
  const text = Array.from({ length: 30 }, (_, i) => `Phrase numéro ${i} du texte.`).join(" ");
  const parts = splitText(text, 300);
  expect(parts.length).toBeGreaterThan(2);
  expect(parts.every((p) => p.length <= 300 && p.endsWith("."))).toBe(true);
  expect(parts.join(" ")).toBe(text);
  expect(splitText("x".repeat(25), 10).join("")).toBe("x".repeat(25));
});
