import { useTranslation } from "react-i18next";
import type { Sponsor } from "@/core/types";

interface Props { items: Sponsor[]; index: number }
export function SponsorScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  return (
    <div className="h-full w-full p-12 flex flex-col items-center justify-center text-center gap-6" data-testid="screen-sponsor">
      <div style={{ fontSize: 28, opacity: 0.7 }}>{t("screens.sponsors_title")}</div>
      <div style={{ fontSize: 64, fontWeight: 700 }}>{it.sponsor_label}</div>
      <div style={{ fontSize: 32, lineHeight: 1.3 }}>{it.dedication_md}</div>
    </div>
  );
}
