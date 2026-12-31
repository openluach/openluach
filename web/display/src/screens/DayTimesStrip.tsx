import { useTranslation } from "react-i18next";
import { evenPages } from "@/core/dayTimes";
import { formatTime } from "@/core/time";
import type { DayTime, HolyWindow } from "@/core/types";
import { ScreenSlot } from "@/slots/ScreenSlot";

interface Props { times: DayTime[]; tz: string }

function Times({ times, tz }: Props) {
  return (
    <>
      {times.map((time) => (
        <div key={time.key}>
          <span className="time-label">{time.label}</span>
          <span className="num">{formatTime(time.at, tz)}</span>
        </div>
      ))}
    </>
  );
}

/** Lever, coucher et sortie des étoiles, en grand sous le panneau central. */
export function KeyTimes({ times, tz }: Props) {
  return (
    <div className="panel key-times" data-testid="key-times" style={{ gridTemplateColumns: `repeat(${times.length}, 1fr)` }}>
      <Times times={times} tz={tz} />
    </div>
  );
}

/** Les autres horaires du jour, en bas de l'écran ; au-delà de dix, ils passent tour à tour. */
export function DayTimesStrip({ times, tz }: Props) {
  const strip = (page: DayTime[]) => <div className="day-strip" data-testid="day-times-strip"><Times times={page} tz={tz} /></div>;
  const pages = evenPages(times, 10);
  if (pages.length < 2) return strip(times);
  return <ScreenSlot items={pages} intervalMs={12000} Component={({ items, index }) => strip(items[index])} />;
}

/** Une page des horaires du jour, dans l'ordre : en liste sur un côté, en grille au centre et en plein écran. */
export function DayTimesPanel({ times, tz, page }: Props & { page?: string }) {
  const { t } = useTranslation();
  return (
    <div className="day-times" data-testid="day-times-panel">
      <h2 className="panel-title display">{t("shul.day_times")}{page && <span className="num"> {page}</span>}</h2>
      <div className="day-times-grid"><Times times={times} tz={tz} /></div>
    </div>
  );
}

/** Allumage et sortie du prochain Chabbat ou de la prochaine fête, en bas de l'écran. */
export function HolyTimesStrip({ window, tz }: { window: HolyWindow; tz: string }) {
  return (
    <div className="day-strip holy-strip" data-testid="holy-times-strip">
      <div><span className="display holy-strip-title">{window.title}</span></div>
      {window.times.map((time) => (
        <div key={time.at}>
          <span className="time-label">{time.label} · {time.day_label}</span>
          <span className="num">{formatTime(time.at, tz)}</span>
        </div>
      ))}
    </div>
  );
}
