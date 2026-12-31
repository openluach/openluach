import { useTranslation } from "react-i18next";
import type { Announcement } from "@/core/types";

interface Props { items: Announcement[]; index: number }
export function AnnouncementsScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const item = items[index % Math.max(items.length, 1)];
  if (!item) return null;
  return (
    <div className="h-full w-full p-12 flex flex-col gap-6" data-testid="screen-announcements">
      <div style={{ fontSize: 28, opacity: 0.7 }}>{t("screens.announcements_title")}</div>
      <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.05 }} data-testid="ann-title">{item.title}</div>
      <div style={{ fontSize: 36, lineHeight: 1.3, whiteSpace: "pre-wrap" }} data-testid="ann-body">{item.body_md}</div>
      {item.priority !== "normal" && (
        <div style={{ fontSize: 24, opacity: 0.8 }}>● {t(`screens.priority.${item.priority}`)}</div>
      )}
    </div>
  );
}
