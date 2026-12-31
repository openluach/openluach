import { renderHook, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useResourceCRUD } from "./useResourceCRUD";

describe("useResourceCRUD", () => {
  it("loads, creates and refreshes", async () => {
    const items = [{ id: 1, name: "x" }];
    const adapter = {
      list: vi.fn(async () => items),
      create: vi.fn(async (i: { name: string }) => { items.push({ id: 2, name: i.name }); return items[1]; }),
      update: vi.fn(async () => ({ id: 1, name: "y" })),
      remove: vi.fn(async () => {}),
    };
    const { result } = renderHook(() => useResourceCRUD<{ id: number; name: string }, { name: string }>(adapter));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.length).toBe(1);
    await act(async () => { await result.current.create({ name: "y" }); });
    expect(adapter.list).toHaveBeenCalledTimes(2);
  });

  it("ignore une lecture dépassée par une plus récente", async () => {
    const answers: ((items: { id: number }[]) => void)[] = [];
    const never = async () => { throw new Error("inutile"); };
    const adapter = { list: () => new Promise<{ id: number }[]>((r) => answers.push(r)), create: never, update: never, remove: never };
    const { result } = renderHook(() => useResourceCRUD<{ id: number }, object>(adapter));
    act(() => { void result.current.refresh(); });
    await act(async () => { answers[1]([{ id: 2 }]); });
    await act(async () => { answers[0]([{ id: 1 }]); });
    expect(result.current.items).toEqual([{ id: 2 }]);
    expect(result.current.loading).toBe(false);
  });
});
