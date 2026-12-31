// Variation of ClassicV: the hero zone is split into two simultaneous panels —
// one dedicated to announcements, one to sponsors/events/halakha.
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

export function CompactV({ data, config }: Props) {
  const criticalAlerts = data.alerts.filter((a) => a.style === "critical");
  return (
    <div
      data-testid="template-compact_v"
      className="h-full w-full grid"
      style={{
        gridTemplateRows: "180px 320px 1fr 1fr 320px 140px",
        gridTemplateAreas: `"hdr" "zmn" "hero1" "hero2" "hor" "tic"`,
      }}>
      <div style={{ gridArea: "hdr" }} className="border-b border-white/10">
        <HeaderZone calendar={data.calendar} zmanim={data.zmanim} siteName={config.name} logoUrl={config.logo_url} showSeconds={config.show_seconds} tz={config.timezone} />
      </div>
      <div style={{ gridArea: "zmn" }} className="border-b border-white/10 overflow-hidden">
        <ZmanimScreen zmanim={data.zmanim} tz={config.timezone} />
      </div>
      {/* Hero 1 — announcements panel */}
      <div style={{ gridArea: "hero1" }} className="relative border-b border-white/10">
        {criticalAlerts.length > 0
          ? <UrgentAlertScreen items={criticalAlerts} index={0} />
          : <ScreenSlot
              items={[
                ...(data.holy_window ? [{ kind: "holy" as const, payload: data.holy_window }] : []),
                ...data.announcements.map((a) => ({ kind: "ann" as const, payload: a })),
              ]}
              intervalMs={10000}
              Component={({ items, index }) => {
                const it = items[index % Math.max(items.length, 1)];
                if (!it) return <SeasonalImageScreen />;
                if (it.kind === "holy") return <HolyTimesScreen window={it.payload} tz={config.timezone} />;
                return <AnnouncementsScreen items={[it.payload]} index={0} />;
              }}
              fallback={<SeasonalImageScreen />}
            />}
      </div>
      {/* Hero 2 — sponsors / events / halakha panel */}
      <div style={{ gridArea: "hero2" }} className="relative">
        <ScreenSlot
          items={[
            ...data.sponsors.map((s) => ({ kind: "sponsor" as const, payload: s })),
            ...data.events.map((e) => ({ kind: "ev" as const, payload: e })),
            ...data.halakha.map((h) => ({ kind: "hk" as const, payload: h })),
          ]}
          intervalMs={10000}
          Component={({ items, index }) => {
            const it = items[index % Math.max(items.length, 1)];
            if (!it) return <SeasonalImageScreen />;
            if (it.kind === "sponsor") return <SponsorScreen items={[it.payload]} index={0} />;
            if (it.kind === "ev") return <EventsScreen items={[it.payload]} index={0} />;
            return <HalakhaScreen items={[it.payload]} index={0} />;
          }}
          fallback={<SeasonalImageScreen />}
        />
      </div>
      <div style={{ gridArea: "hor" }} className="border-t border-white/10">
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
