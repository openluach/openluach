import { afterEach, expect, test, vi } from "vitest";
import { boardNow, syncBoardTime } from "./boardTime";

afterEach(() => { syncBoardTime(new Date().toISOString()); vi.useRealTimers(); });

test("l'écran suit l'heure du serveur, pas celle de l'appareil", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-06T10:00:00Z"));
  syncBoardTime("2027-01-06T10:04:00Z");
  expect(new Date(boardNow()).toISOString()).toBe("2027-01-06T10:04:00.000Z");
  vi.advanceTimersByTime(30_000);
  syncBoardTime("2027-01-06T10:04:29Z"); // une seconde de trajet : on ne bouge pas
  expect(new Date(boardNow()).toISOString()).toBe("2027-01-06T10:04:30.000Z");
  syncBoardTime("n'importe quoi");
  expect(new Date(boardNow()).toISOString()).toBe("2027-01-06T10:04:30.000Z");
});
