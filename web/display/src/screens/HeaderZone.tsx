import { ClockZone } from "./ClockZone";
import type { CalendarSnapshot, Zmanim } from "@/core/types";

interface Props {
  calendar: CalendarSnapshot;
  zmanim: Zmanim;
  siteName: string;
  logoUrl: string | null;
  showSeconds: boolean;
  tz?: string;
}

export function HeaderZone({ calendar, siteName, logoUrl, showSeconds, tz }: Props) {
  return (
    <div className="flex items-center justify-between px-8" style={{ height: "100%" }}>
      <div className="flex items-center gap-6">
        {logoUrl && (
          <img src={logoUrl} alt="" style={{ height: 96, width: "auto" }} />
        )}
        <div className="flex flex-col gap-2">
          <div data-testid="site-name" style={{ fontSize: 36, fontWeight: 700 }}>{siteName}</div>
          <div className="flex gap-6 opacity-80" style={{ fontSize: 22 }}>
            <span data-testid="parasha">{calendar.parasha}</span>
            <span data-testid="daf">{calendar.daf_label ?? `${calendar.daf.tractate} ${calendar.daf.page}`}</span>
            {calendar.omer.in_omer && <span data-testid="omer">{calendar.omer_label ?? `Omer ${calendar.omer.day}`}</span>}
          </div>
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <div data-testid="hebrew-date" style={{ fontSize: 32, lineHeight: 1.2, fontWeight: 600 }}>
          {calendar.hebrew_label ?? `${calendar.hebrew.day} ${calendar.hebrew.month} ${calendar.hebrew.year}`}
        </div>
        <ClockZone showSeconds={showSeconds} sizePx={84} tz={tz} />
        <div style={{ fontSize: 20, lineHeight: 1.2, opacity: 0.7 }}>
          {calendar.gregorian_label ?? new Date(calendar.gregorian).toLocaleDateString()}
        </div>
      </div>
    </div>
  );
}
