import { useTranslation } from "react-i18next";
import type { Hiloula } from "@/core/types";

interface Props { items: Hiloula[]; index: number }
export function HiloulotScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  return (
    <div className="h-full w-full px-12 flex items-center justify-center gap-8 overflow-hidden" data-testid="screen-hiloulot">
      <span style={{ fontSize: 24, opacity: 0.7 }}>{t("screens.hiloulot_title")}:</span>
      <span style={{ fontSize: 32, fontWeight: 600 }}>{it.name}</span>
      <span style={{ fontSize: 30 }} className="font-hebrew">{it.hebrew_name}</span>
    </div>
  );
}
