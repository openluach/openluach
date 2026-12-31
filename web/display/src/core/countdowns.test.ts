import { expect, test } from "vitest";
import { countdownLeft, countdownPhase, eveningPhase } from "./countdowns";

const at = (time: string) => new Date(`2027-01-06T${time}Z`).getTime();
const item = (holds: string, ends: string) => ({
  key: "netz", title: "", opinion: "", full: true,
  at: "2027-01-06T04:40:00Z", starts_at: "2027-01-06T04:30:00Z", holds_at: `2027-01-06T${holds}Z`, ends_at: `2027-01-06T${ends}Z`,
});

test("chaque moment a sa place", () => {
  const usual = item("04:35:00", "04:42:00");
  expect(["04:29:59", "04:30:00", "04:34:59", "04:35:00", "04:41:59", "04:42:00"].map((t) => countdownPhase(usual, at(t))))
    .toEqual(["off", "rotate", "rotate", "hold", "hold", "off"]);
  // Jamais seul avant l'heure, mais seul après.
  expect(["04:39:59", "04:40:00", "04:42:00"].map((t) => countdownPhase(item("04:40:00", "04:42:00"), at(t)))).toEqual(["rotate", "hold", "off"]);
});

test("le temps qui reste", () => {
  const usual = item("04:35:00", "04:42:00");
  expect(countdownLeft(usual, at("04:30:55"))).toEqual({ text: "9:05", part: 545 / 600 });
  expect(countdownLeft(usual, at("04:39:59")).text).toBe("0:01");
  expect(countdownLeft(usual, at("04:40:00")).text).toBeNull();
});

test("le soir : seul d'abord, puis avec les autres jusqu'à la fin", () => {
  const omer = { key: "omer", count: 1, title: "", text: "", note: "", blessings: [], full: true, starts_at: "2027-01-06T17:00:00Z", holds_until: "2027-01-06T17:30:00Z", ends_at: "2027-01-06T22:00:00Z" };
  expect(["16:59:59", "17:00:00", "17:29:59", "17:30:00", "22:00:00"].map((t) => eveningPhase(omer, at(t)))).toEqual(["off", "hold", "hold", "rotate", "off"]);
});
