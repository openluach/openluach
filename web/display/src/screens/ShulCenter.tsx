import type { Alert } from "@/core/types";
import type { Slide } from "@/screens/shulSlides";
import { AlertRibbon } from "@/screens/AlertRibbon";
import { UrgentAlertScreen } from "@/screens/UrgentAlertScreen";
import { SeasonalImageScreen } from "@/screens/SeasonalImageScreen";
import { ScreenSlot } from "@/slots/ScreenSlot";
import { Crossfade } from "@/slots/Crossfade";
import { Countdown } from "@/slots/Countdown";

interface Props {
  alerts: Alert[];
  slide?: Slide;
  /** La clé du décompte ; absente s'il n'est pas affiché. */
  countdown?: string;
  /** Le panneau occupe tout l'écran sous l'en-tête. */
  full: boolean;
}

/** Le panneau qui tourne, au centre ou en plein écran. Une alerte critique le prend tout entier. */
export function ShulCenter({ alerts, slide, countdown, full }: Props) {
  const critical = alerts.filter((a) => a.style === "critical");
  const className = `panel shul-slot${full ? " shul-full" : ""}`;
  if (critical.length > 0) {
    return (
      <div className={className}>
        <ScreenSlot items={critical} intervalMs={8000} Component={UrgentAlertScreen} />
      </div>
    );
  }
  return (
    <div className={className}>
      <AlertRibbon items={alerts} />
      <div className="shul-slides">
        <Crossfade id={slide?.key ?? ""}>{slide?.node ?? <SeasonalImageScreen />}</Crossfade>
        {slide && countdown && <Countdown key={countdown} seconds={slide.seconds} />}
      </div>
    </div>
  );
}
