import { useTranslation } from "react-i18next";
import type { DisplayEvent } from "@/core/types";

interface Props { items: DisplayEvent[]; index: number }
export function EventsScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  return (
    <div className="h-full w-full p-12 flex flex-col gap-6" data-testid="screen-events">
      <div style={{ fontSize: 28, opacity: 0.7 }}>{t("screens.events_title")}</div>
      <div style={{ fontSize: 72, fontWeight: 700 }}>{it.title}</div>
      <div style={{ fontSize: 32, opacity: 0.8 }}>
        {it.at_civil_date}{it.at_time ? ` · ${it.at_time}` : ""}{it.location_label ? ` · ${it.location_label}` : ""}
      </div>
      <div style={{ fontSize: 30 }}>{it.description_md}</div>
    </div>
  );
}
