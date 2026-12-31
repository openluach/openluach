import { useTranslation } from "react-i18next";
import { formatTime } from "@/core/time";
import { waitFor } from "@/core/nextService";
import type { NextService } from "@/core/types";

interface Props { next: NextService; now: number; tz: string }

/** Le prochain office en grand, avec le temps qui reste. */
export function NextServiceBand({ next, now, tz }: Props) {
  const { t, i18n } = useTranslation();
  const wait = waitFor(next.at, now, tz);
  const label = {
    now: () => t("shul.next.now"),
    minutes: () => t("shul.next.minutes", { minutes: (wait as { minutes: number }).minutes }),
    hours: () => {
      const { hours, minutes } = wait as { hours: number; minutes: number };
      return t(minutes ? "shul.next.hours" : "shul.next.hours_only", { hours, minutes: String(minutes).padStart(2, "0") });
    },
    tomorrow: () => t("shul.next.tomorrow"),
    day: () => (wait as { at: Date }).at.toLocaleDateString(i18n.language, { weekday: "long", timeZone: tz }),
  }[wait.kind]();
  const soon = wait.kind === "now" || (wait.kind === "minutes" && wait.minutes <= 10);
  return (
    <div className={`next-service${soon ? " soon" : ""}`} data-testid="next-service">
      <div className="next-name">
        <span className="next-label">{t("shul.next.title")}</span>
        <span className={`display${next.service.length > 14 ? " long" : ""}`}>{next.service}</span>
      </div>
      <span className="num next-time">{formatTime(next.at, tz)}</span>
      <span className="next-wait">{label}</span>
    </div>
  );
}
