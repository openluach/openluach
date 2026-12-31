import { expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import "@/lib/i18n";
import AboutPage from "./AboutPage";

test("la mention demandée par NOTICE.md est affichée, et chaque texte est livré avec l'app", () => {
  render(<AboutPage />);
  expect(readFileSync("../../NOTICE.md", "utf8")).toContain("OpenLuach, créé par Lirone Chimoni");
  expect(screen.getByText("OpenLuach, créé par Lirone Chimoni")).toBeInTheDocument();
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(3);
  for (const link of links) expect(existsSync(`public/${link.getAttribute("href")!.split("/").pop()}`)).toBe(true);
  expect(readFileSync("public/mentions.txt", "utf8")).toBe(readFileSync("../../NOTICE.md", "utf8"));
  expect(readFileSync("public/licence.txt", "utf8")).toBe(readFileSync("../../LICENSE", "utf8"));
});
