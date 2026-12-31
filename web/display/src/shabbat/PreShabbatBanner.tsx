import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { boardNow } from "@/core/boardTime";

interface Props {
  candleLighting: string; // ISO-8601
}

function mmss(remainingMs: number): string {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  const m = Math.floor(total / 60).toString().padStart(2, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export function PreShabbatBanner({ candleLighting }: Props) {
  const { t } = useTranslation();
  const target = new Date(candleLighting).getTime();
  const [remaining, setRemaining] = useState(target - boardNow());

  useEffect(() => {
    const id = setInterval(() => setRemaining(target - boardNow()), 1000);
    return () => clearInterval(id);
  }, [target]);

  return (
    <div
      data-testid="pre-shabbat-banner"
      // Thin horizontal strip across the top — overlays the very top edge
      // of the header without hiding the clock/parasha line below.
      className="absolute top-0 inset-x-0 bg-[color:var(--accent)] text-white py-[10px] px-[24px] text-center font-bold z-50 whitespace-nowrap overflow-hidden"
      style={{ fontSize: 36, lineHeight: 1.2 }}
    >
      {t("shabbat.countdown", "Allumage des bougies dans")} {mmss(remaining)}
    </div>
  );
}
