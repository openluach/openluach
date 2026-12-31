import type { Alert } from "@/core/types";

interface Props {
  items: Alert[];
  index: number;
  // When true, render the ticker variant (one short line, small padding/font).
  // Defaults to false for the full-screen hero variant used for critical alerts.
  compact?: boolean;
}
const style2bg: Record<Alert["style"], string> = {
  info: "bg-blue-700",
  warning: "bg-amber-700",
  critical: "bg-red-700",
};
export function UrgentAlertScreen({ items, index, compact = false }: Props) {
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  const padding = compact ? "px-12" : "p-12";
  const fontSize = compact ? 32 : 64;
  return (
    <div className={`h-full w-full ${padding} flex items-center justify-center text-center overflow-hidden ${style2bg[it.style]}`} data-testid="screen-urgent">
      <div style={{ fontSize, fontWeight: 700 }}>{it.message}</div>
    </div>
  );
}
