import { useTranslation } from "react-i18next";
import { useBoxClock, useNow } from "@/lib/clock";
import { formatInstant } from "@/lib/dates";
import { useBoardZone } from "@/lib/site";

/** Une ligne : l'heure du tableau, d'où elle vient et quand elle a été réglée. */
export function ClockLine() {
  const { t, i18n } = useTranslation();
  const clock = useBoxClock();
  const zone = useBoardZone();
  const now = useNow();
  if (!clock) return null;
  const lang = i18n.resolvedLanguage ?? "fr";
  const { gap, clock: { source, synced_at } } = clock;
  return (
    <p className="text-sm text-muted-foreground" data-testid="clock-line">
      {gap !== null && <>{t("clock.line")} : <span className="font-medium text-foreground">{formatInstant(new Date(now + gap).toISOString(), lang, zone)}</span>. </>}
      {t(`clock.source.${synced_at ? source : "device"}`, { when: synced_at && formatInstant(synced_at, lang, zone) })}
    </p>
  );
}
