import { useTranslation } from "react-i18next";
import { deviceZone } from "@/lib/dates";

/** Prévient que les heures sont celles de la synagogue quand l'appareil est réglé sur un autre fuseau. */
export function ZoneNote({ zone }: { zone: string }) {
  const { t } = useTranslation();
  const canonical = Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
  if (canonical === deviceZone()) return null;
  return <p className="text-xs text-muted-foreground" data-testid="zone-note">{t("common.board_zone", { zone })}</p>;
}
