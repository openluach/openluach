import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { DisplayData, DisplayConfig } from "@/core/types";
import { dayTimes, splitKeyTimes } from "@/core/dayTimes";
import { pickNext } from "@/core/nextService";
import { useClock } from "@/core/useClock";
import { DEFAULT_LAYOUT, type SideZone } from "@/core/layout";
import { ShulHeader } from "@/screens/ShulHeader";
import { NextServiceBand } from "@/screens/NextServiceBand";
import { ShulCenter } from "@/screens/ShulCenter";
import { MemorialWall } from "@/screens/MemorialWall";
import { DayTimesStrip, HolyTimesStrip, KeyTimes } from "@/screens/DayTimesStrip";
import { announcementCards, buildSlides, classPages, dayTimePages, memorialPages, prayerPanels, type SlideContext } from "@/screens/shulSlides";
import { Crossfade } from "@/slots/Crossfade";
import { ScreenSlot } from "@/slots/ScreenSlot";
import { useRotation } from "@/slots/useRotation";

interface Props { data: DisplayData; config: DisplayConfig; vertical: boolean }

function Page({ items, index }: { items: ReactElement[]; index: number }) {
  return items[index];
}

/** Un panneau de côté, ou null s'il n'a rien à montrer : le centre prend alors sa place. */
function sidePanel(zone: SideZone, context: SlideContext, seconds: number): ReactElement | null {
  const { data } = context;
  const rotating = (items: ReactElement[]) =>
    items.length ? <ScreenSlot items={items} intervalMs={seconds * 1000} Component={Page} /> : null;
  switch (zone) {
    case "weekday":
    case "shabbat": {
      const panels = prayerPanels(zone, context);
      return panels.length === 1 ? panels[0].node : rotating(panels.map((p) => p.node));
    }
    case "day_times": {
      const pages = dayTimePages(context, context.vertical ? 12 : 16);
      return pages.length === 1 ? pages[0].node : rotating(pages.map((page) => page.node));
    }
    case "memorials": return rotating(memorialPages(data.memorials ?? [], 5).map((page) => <MemorialWall items={page} columns={1} />));
    case "announcements": return rotating(announcementCards(context, false).filter((card) => !card.full).map((card) => card.node));
    case "classes": return rotating(classPages(data.classes ?? [], 4).map((page) => page.node));
    default: return null;
  }
}

/** Gabarit « synagogue » : l'en-tête, puis des panneaux fixes autour d'un centre qui tourne, ou un seul grand écran. */
export function ShulBoard({ data, config, vertical }: Props) {
  const { t, i18n } = useTranslation();
  const layout = config.layout ?? DEFAULT_LAYOUT;
  const now = useClock().getTime();
  const alone = (data.announcements ?? []).some((a) => a.exclusive);
  const next = (layout.next_service ?? true) && !alone ? pickNext(data.next_services, now) : undefined;
  const context: SlideContext = { data, config, t, language: i18n.language, vertical, next, now };
  const tz = config.timezone;
  const alerts = data.alerts ?? [];

  const zoned = layout.mode !== "full";
  const side = (zone: SideZone) => {
    const node = zoned ? sidePanel(zone, context, layout.screens.find((s) => s.type === zone)?.seconds ?? 12) : null;
    return node && { zone, node };
  };
  const right = side(layout.right);
  const left = side(layout.left);
  const bottom = !zoned || layout.bottom === "none" || (layout.bottom === "holy_times" && !data.holy_window) ? null : layout.bottom;

  const fixed = [right?.zone, left?.zone, bottom].filter((zone): zone is NonNullable<typeof zone> => !!zone);
  const slides = buildSlides(layout, fixed, context);
  const { current, running, cycle } = useRotation(slides, alerts.some((a) => a.style === "critical"), JSON.stringify(layout));
  const full = !zoned || (current?.full ?? false);
  const center = <ShulCenter alerts={alerts} slide={current} countdown={running && layout.countdown ? cycle : undefined} full={full} />;

  // « Droite » est la vraie droite de l'écran, dans toutes les langues.
  const rtl = i18n.dir() === "rtl";
  const panel = (s: typeof right) => s && <div key={s.zone} className="panel shul-zone" data-testid={`zone-${s.zone}`}>{s.node}</div>;
  const first = panel(rtl ? right : left);
  const last = panel(rtl ? left : right);
  const times = splitKeyTimes(dayTimes(data, t));
  const keyTimes = right?.zone === "day_times" || left?.zone === "day_times" || !times.key.length ? null : <KeyTimes times={times.key} tz={tz} />;

  const band = next && <NextServiceBand next={next} now={now} tz={tz} />;
  const rows = (...sizes: (string | false | null | undefined)[]) => ({ gridTemplateRows: sizes.filter(Boolean).join(" ") });

  let body: ReactElement;
  if (full) body = <div className="shul-stack full" style={rows(band && "var(--band)", "minmax(0, 1fr)")}>{band}{center}</div>;
  else if (vertical) {
    body = (
      <div className="shul-stack" style={rows(band && "var(--band)", (first || last) && (band ? "570px" : "690px"), keyTimes && "122px", "minmax(0, 1fr)")}>
        {band}
        {(first || last) && <div className="shul-prayers">{first}{last}</div>}
        {keyTimes}
        {center}
      </div>
    );
  } else {
    const column = "minmax(460px, 25%)";
    body = (
      <div className="shul-body" style={{ gridTemplateColumns: [first ? column : "", "minmax(0, 1fr)", last ? column : ""].filter(Boolean).join(" ") }}>
        {first}
        <div className="shul-center" style={rows(band && "var(--band)", "minmax(0, 1fr)", keyTimes && "118px")}>{band}{center}{keyTimes}</div>
        {last}
      </div>
    );
  }

  return (
    <div data-testid={vertical ? "template-shul_v" : "template-shul_h"}
      className={`shul-board${vertical ? " shul-vertical" : ""}`}>
      <ShulHeader calendar={data.calendar} siteName={config.name} logoUrl={config.logo_url} showSeconds={config.show_seconds} tz={tz} />
      <div className="shul-main">
        <Crossfade id={full ? "full" : "panels"}>
          <div className={`shul-frame${full || !bottom ? " no-bottom" : ""}`}>
            {body}
            {!full && bottom === "day_times" && <DayTimesStrip times={times.others} tz={tz} />}
            {!full && bottom === "holy_times" && data.holy_window && <HolyTimesStrip window={data.holy_window} tz={tz} />}
          </div>
        </Crossfade>
      </div>
    </div>
  );
}
