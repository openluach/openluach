import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createReconnectingWS } from "./ws";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Comme un navigateur : une connexion ratée signale « error » puis « close ». */
function failing() {
  const made: EventTarget[] = [];
  const ctor = () => {
    const socket = Object.assign(new EventTarget(), { close: () => {} });
    made.push(socket);
    setTimeout(() => {
      socket.dispatchEvent(new Event("error"));
      socket.dispatchEvent(new Event("close"));
    }, 5);
    return socket as unknown as WebSocket;
  };
  return { made, ctor };
}

test("un serveur arrêté ne multiplie pas les connexions", () => {
  const { made, ctor } = failing();
  const handle = createReconnectingWS("ws://x", { onEvent: () => {}, ctor });
  vi.advanceTimersByTime(300_000);
  // 1, 2, 4, 8, 16 puis toutes les 30 secondes.
  expect(made.length).toBeGreaterThan(8);
  expect(made.length).toBeLessThan(20);
  handle.close();
  const before = made.length;
  vi.advanceTimersByTime(120_000);
  expect(made.length).toBe(before);
});
