// Like ClassicH but with a wider Zmanim sidebar: gridTemplateColumns "480px 1fr 360px".
// The wider column gives more visual air around the same Zmanim labels.
import type { DisplayData, DisplayConfig } from "@/core/types";
import { HeaderZone } from "@/screens/HeaderZone";
import { ZmanimScreen } from "@/screens/ZmanimScreen";
import { TfilotScreen } from "@/screens/TfilotScreen";
import { AnnouncementsScreen } from "@/screens/AnnouncementsScreen";
import { SponsorScreen } from "@/screens/SponsorScreen";
import { EventsScreen } from "@/screens/EventsScreen";
import { HalakhaScreen } from "@/screens/HalakhaScreen";
import { HolyTimesScreen } from "@/screens/HolyTimesScreen";
import { SeasonalImageScreen } from "@/screens/SeasonalImageScreen";
import { AzkarotScreen } from "@/screens/AzkarotScreen";
import { HiloulotScreen } from "@/screens/HiloulotScreen";
import { UrgentAlertScreen } from "@/screens/UrgentAlertScreen";
import { ScreenSlot } from "@/slots/ScreenSlot";

interface Props { data: DisplayData; config: DisplayConfig }

export function ZmanimFocusH({ data, config }: Props) {
  const criticalAlerts = data.alerts.filter((a) => a.style === "critical");
  return (
    <div
      data-testid="template-zmanim_focus_h"
      className="h-full w-full grid"
      style={{
        gridTemplateColumns: "480px 1fr 360px",
        gridTemplateRows: "180px 1fr 160px",
        gridTemplateAreas: `"hdr hdr hdr" "zmn hero hor" "tic tic tic"`,
      }}
    >
      <div style={{ gridArea: "hdr" }} className="border-b border-white/10">
        <HeaderZone
          calendar={data.calendar}
          zmanim={data.zmanim}
          siteName={config.name}
          logoUrl={config.logo_url}
          showSeconds={config.show_seconds} tz={config.timezone}
        />
      </div>
      <div style={{ gridArea: "zmn" }} className="border-r border-white/10">
        <ZmanimScreen zmanim={data.zmanim} tz={config.timezone} />
      </div>
      <div style={{ gridArea: "hero" }} className="relative">
        {criticalAlerts.length > 0 ? (
          <UrgentAlertScreen items={criticalAlerts} index={0} />
        ) : (
          <ScreenSlot
            items={[
              ...(data.holy_window ? [{ kind: "holy" as const, payload: data.holy_window }] : []),
              ...data.announcements.map((a) => ({ kind: "ann" as const, payload: a })),
              ...data.sponsors.map((s) => ({ kind: "sponsor" as const, payload: s })),
              ...data.events.map((e) => ({ kind: "ev" as const, payload: e })),
              ...data.halakha.map((h) => ({ kind: "hk" as const, payload: h })),
            ]}
            intervalMs={10000}
            Component={({ items, index }) => {
              const it = items[index % Math.max(items.length, 1)];
              if (!it) return <SeasonalImageScreen />;
              if (it.kind === "holy") return <HolyTimesScreen window={it.payload} tz={config.timezone} />;
              switch (it.kind) {
                case "ann":    return <AnnouncementsScreen items={[it.payload]} index={0} />;
                case "sponsor":return <SponsorScreen items={[it.payload]} index={0} />;
                case "ev":     return <EventsScreen items={[it.payload]} index={0} />;
                case "hk":     return <HalakhaScreen items={[it.payload]} index={0} />;
              }
            }}
            fallback={<SeasonalImageScreen />}
          />
        )}
      </div>
      <div style={{ gridArea: "hor" }} className="border-l border-white/10">
        <TfilotScreen entries={data.prayer_schedule} calendar={data.calendar} zmanim={data.zmanim} tz={config.timezone} />
      </div>
      <div style={{ gridArea: "tic" }} className="border-t border-white/10 flex items-center">
        <ScreenSlot
          items={[
            ...data.azkarot.map((a) => ({ kind: "az" as const, payload: a })),
            ...data.hiloulot.map((h) => ({ kind: "hi" as const, payload: h })),
            ...data.alerts.filter((a) => a.style !== "critical").map((a) => ({ kind: "al" as const, payload: a })),
          ]}
          intervalMs={8000}
          Component={({ items, index }) => {
            const it = items[index % Math.max(items.length, 1)];
            if (!it) return null;
            if (it.kind === "az") return <AzkarotScreen items={[it.payload]} index={0} />;
            if (it.kind === "hi") return <HiloulotScreen items={[it.payload]} index={0} />;
            return <UrgentAlertScreen items={[it.payload]} index={0} compact />;
          }}
        />
      </div>
    </div>
  );
}
