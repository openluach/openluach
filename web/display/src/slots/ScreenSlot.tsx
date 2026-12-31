import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Crossfade } from "./Crossfade";

interface Props<T> {
  items: T[];
  Component: ComponentType<{ items: T[]; index: number }>;
  intervalMs: number;
  fallback?: ReactNode;
}

export function ScreenSlot<T>({ items, Component, intervalMs, fallback }: Props<T>) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const tick = setInterval(() => setIndex((i) => (i + 1) % items.length), intervalMs);
    return () => clearInterval(tick);
  }, [items.length, intervalMs]);

  if (items.length === 0) return <>{fallback ?? null}</>;
  const position = index % items.length;
  return (
    <div className="relative h-full w-full">
      <Crossfade id={String(position)}><Component items={items} index={position} /></Crossfade>
    </div>
  );
}
