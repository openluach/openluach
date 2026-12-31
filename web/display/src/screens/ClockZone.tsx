import { formatTime } from "@/core/time";
import { useClock } from "@/core/useClock";

interface Props { showSeconds?: boolean; sizePx?: number; tz?: string }
export function ClockZone({ showSeconds = false, sizePx = 96, tz }: Props) {
  const now = useClock();
  return (
    <span data-testid="clock" className="font-bold tabular-nums" style={{ fontSize: `${sizePx}px`, lineHeight: 1 }}>
      {formatTime(now, tz, showSeconds)}
    </span>
  );
}
