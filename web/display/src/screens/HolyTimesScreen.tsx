import { formatTime } from "@/core/time";
import type { HolyWindow } from "@/core/types";

interface Props { window: HolyWindow; tz: string }

/** Les horaires du prochain Chabbat ou de la prochaine fête : allumage et sortie. */
export function HolyTimesScreen({ window, tz }: Props) {
  return (
    <div className="holy-times h-full w-full p-12 flex flex-col justify-center" data-testid="screen-holy-times">
      <div className="holy-title display">{window.title}</div>
      <ul style={{ marginTop: 40 }}>
        {window.times.map((time) => (
          <li key={time.at} className="flex justify-between items-baseline" style={{ borderBottom: "2px solid var(--border)", padding: "16px 0" }}>
            <span>{time.label} <span style={{ opacity: 0.65 }}>· {time.day_label}</span></span>
            <span className="num">{formatTime(time.at, tz)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
