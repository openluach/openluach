import { useTranslation } from "react-i18next";
import type { Halakha } from "@/core/types";

interface Props { items: Halakha[]; index: number }
export function HalakhaScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  return (
    <div className="h-full w-full p-12 flex flex-col gap-6" data-testid="screen-halakha">
      <div style={{ fontSize: 28, opacity: 0.7 }}>{t("screens.halakha_title")}</div>
      <div style={{ fontSize: 36, lineHeight: 1.4 }}>{it.text_md}</div>
      <div style={{ fontSize: 24, opacity: 0.7 }}>{it.source_label}</div>
    </div>
  );
}
