import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { EveningScreen } from "./EveningScreen";

const item = { key: "chanukah", count: 3, title: "נר שלישי", text: "", note: "", blessings: ["א", "ב"], starts_at: "", holds_until: "", ends_at: "", full: true };

test("la hanoukia : autant de flammes que de soirs, à partir de la droite, et le chamach", () => {
  render(<EveningScreen item={item} />);
  const candles = Array.from(screen.getByTestId("evening-chanukah").querySelectorAll("g"));
  expect(candles.map((g) => g.getAttribute("data-lit"))).toEqual(["true", "true", "true", "false", "false", "false", "false", "false", "true"]);
  const xs = candles.slice(0, 8).map((g) => Number(g.querySelector("rect")!.getAttribute("x")));
  expect(xs).toEqual([...xs].sort((a, b) => b - a));
});

test("le Omer : le nombre, le compte et la bénédiction", () => {
  render(<EveningScreen item={{ ...item, key: "omer", count: 33, text: "היום", blessings: ["ברוך"] }} />);
  expect(screen.getByTestId("evening-omer")).toHaveTextContent("33ברוךהיום");
});
