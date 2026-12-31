import { useTranslation } from "react-i18next";
import type { components } from "@openluach/shared";
import { formatInstant } from "@/lib/dates";
import { useBoardZone } from "@/lib/site";

export type BackupSummary = components["schemas"]["BackupSummary"];

const LISTS = ["prayers", "hazkarot", "announcements", "urgent-alerts", "halakha", "events", "sponsors"];

/** Ce que contient une sauvegarde : de quelle synagogue, de quand, et combien d'entrées. */
export function BackupContents({ backup }: { backup: BackupSummary }) {
  const { t, i18n } = useTranslation();
  const zone = useBoardZone();
  const lists = [...LISTS, ...Object.keys(backup.counts).filter((k) => !LISTS.includes(k))];
  const line = (key: string, name: string, count: number) => (
    <div key={key} className="flex justify-between gap-3"><dt>{name}</dt><dd className="tabular-nums">{count}</dd></div>
  );
  return (
    <div className="space-y-2 text-sm">
      <p className="text-base font-medium [overflow-wrap:anywhere]" data-testid="backup-name"><bdi>{backup.name || t("backup.no_name")}</bdi></p>
      <p className="text-muted-foreground">{t("backup.made_at", { date: formatInstant(backup.created_at, i18n.language, zone) })}</p>
      <dl className="max-w-xs">
        {lists.map((k) => line(k, t(`backup.lists.${k}`, { defaultValue: k }), backup.counts[k] ?? 0))}
        {line("images", t("backup.images"), backup.images)}
      </dl>
    </div>
  );
}

/** Les entrées que cette box n'a pas pu reprendre entièrement. */
export function BackupWarnings({ backup }: { backup: BackupSummary }) {
  const { t } = useTranslation();
  if (backup.warnings.length === 0) return null;
  return (
    <div className="rounded-md border border-yellow-300 bg-yellow-50 text-yellow-950 p-3 text-sm space-y-2" data-testid="backup-warnings">
      <p className="font-medium">{t("backup.warnings_title")}</p>
      <ul className="list-disc ps-5 space-y-1 max-h-60 overflow-y-auto">
        {backup.warnings.map((w, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            {w.collection === "site" ? t("backup.logo_missing") : <>{t(`backup.lists.${w.collection}`, { defaultValue: w.collection })} : <bdi>{w.label || t("backup.no_title")}</bdi>. {t(`backup.reasons.${w.reason}`)}</>}
          </li>
        ))}
      </ul>
    </div>
  );
}
