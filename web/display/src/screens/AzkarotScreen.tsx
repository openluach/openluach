import { useTranslation } from "react-i18next";
import type { Azkara } from "@/core/types";

interface Props { items: Azkara[]; index: number }
// Rendered inside the ticker row (≈140–160px tall) of every template, so the
// content stays on a single horizontal line.
export function AzkarotScreen({ items, index }: Props) {
  const { t } = useTranslation();
  const it = items[index % Math.max(items.length, 1)];
  if (!it) return null;
  return (
    <div className="h-full w-full px-12 flex items-center justify-center gap-8 overflow-hidden" data-testid="screen-azkarot">
      <span style={{ fontSize: 24, opacity: 0.7 }}>{t("screens.azkarot_title")}</span>
      <span style={{ fontSize: 40, fontWeight: 700 }} className="font-hebrew">{it.hebrew_name}</span>
      <span style={{ fontSize: 28, opacity: 0.85 }}>{it.display_name}</span>
      {it.is_yahrzeit_today && <span style={{ fontSize: 22, opacity: 0.7 }}>★ Yahrzeit</span>}
    </div>
  );
}
