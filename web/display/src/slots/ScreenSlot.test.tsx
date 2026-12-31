import { render, act, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ScreenSlot } from "./ScreenSlot";

function FakeScreen({ index, items }: any) {
  return <div data-testid="fake">item-{items[index % items.length]?.id}</div>;
}

describe("ScreenSlot", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("rotates through items every interval", () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    render(
      <ScreenSlot
        items={items}
        Component={FakeScreen}
        intervalMs={2000}
        fallback={<div data-testid="fb">fb</div>}
      />
    );
    const texts = () => screen.getAllByTestId("fake").map((el) => el.textContent);
    expect(texts()).toEqual(["item-1"]);
    for (const [before, after] of [[1, 2], [2, 3], [3, 1]]) {
      const old = screen.getByTestId("fake");
      act(() => { vi.advanceTimersByTime(before === 1 ? 2000 : 1000); });
      // L'ancien écran reste dessous, intact, le temps que le nouveau apparaisse : jamais de vide.
      expect(texts()).toEqual([`item-${before}`, `item-${after}`]);
      expect(old).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(texts()).toEqual([`item-${after}`]);
    }
  });

  it("renders fallback if items is empty", () => {
    render(<ScreenSlot items={[]} Component={FakeScreen} intervalMs={1000} fallback={<div data-testid="fb">fb</div>} />);
    expect(screen.getByTestId("fb")).toBeInTheDocument();
  });
});
