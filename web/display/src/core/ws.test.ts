import { describe, it, expect, vi } from "vitest";
import { createReconnectingWS } from "./ws";

describe("createReconnectingWS", () => {
  it("calls onEvent when receiving a message", async () => {
    const onEvent = vi.fn();
    const fakeWS: any = {
      addEventListener(type: string, cb: any) { fakeWS[type] = cb; },
      removeEventListener() {},
      close() {},
    };
    const ctor = vi.fn(() => fakeWS);
    const handle = createReconnectingWS("ws://x", { onEvent, ctor });
    fakeWS.open?.();
    fakeWS.message?.({ data: JSON.stringify({ type: "refresh" }) });
    expect(onEvent).toHaveBeenCalledWith({ type: "refresh" });
    handle.close();
  });
});
