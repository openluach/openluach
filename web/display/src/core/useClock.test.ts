import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useClock } from "./useClock";

describe("useClock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ticks every second", () => {
    const t0 = new Date("2026-05-26T10:00:00Z");
    vi.setSystemTime(t0);
    const { result } = renderHook(() => useClock());
    const first = result.current.getTime();
    act(() => { vi.advanceTimersByTime(1000); });
    const second = result.current.getTime();
    expect(second - first).toBeGreaterThanOrEqual(1000);
  });
});
