import { expect, test } from "vitest";
import { pickNext, waitFor } from "./nextService";

const TZ = "Asia/Jerusalem";
const at = (s: string) => new Date(s).getTime();
const service = (time: string, name = "x") => ({ list: "weekday" as const, service: name, index: 0, at: time });
const list = [service("2027-01-06T14:00:00Z", "a"), service("2027-01-06T14:03:00Z", "b"), service("2027-01-07T04:00:00Z", "c")];

test("un office commencé reste cinq minutes, ou jusqu'au suivant", () => {
  expect(pickNext(list, at("2027-01-06T13:00:00Z"))?.service).toBe("a");
  expect(pickNext(list, at("2027-01-06T14:02:00Z"))?.service).toBe("a");
  expect(pickNext(list, at("2027-01-06T14:03:00Z"))?.service).toBe("b");
  expect(pickNext(list, at("2027-01-06T14:08:00Z"))?.service).toBe("c");
  expect(pickNext(list, at("2027-01-08T14:08:00Z"))).toBeUndefined();
  expect(pickNext(undefined, 0)).toBeUndefined();
});

test("le temps qui reste, au jour de la synagogue", () => {
  const wait = (time: string, now: string) => waitFor(time, at(now), TZ);
  expect(wait("2027-01-06T14:00:00Z", "2027-01-06T14:00:10Z")).toEqual({ kind: "now" });
  expect(wait("2027-01-06T14:00:00Z", "2027-01-06T13:35:30Z")).toEqual({ kind: "minutes", minutes: 25 });
  expect(wait("2027-01-06T14:00:00Z", "2027-01-06T10:55:00Z")).toEqual({ kind: "hours", hours: 3, minutes: 5 });
  // 23:30 à Jérusalem : l'office de 06:00 est « demain » ; à 00:30, il est aujourd'hui.
  expect(wait("2027-01-07T04:00:00Z", "2027-01-06T21:30:00Z")).toEqual({ kind: "tomorrow" });
  expect(wait("2027-01-07T04:00:00Z", "2027-01-06T22:30:00Z")).toEqual({ kind: "hours", hours: 5, minutes: 30 });
  expect(wait("2027-01-10T04:00:00Z", "2027-01-08T10:00:00Z").kind).toBe("day");
});
