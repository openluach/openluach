import { useTranslation } from "react-i18next";
import { formatTime } from "@/core/time";
import type { Zmanim } from "@/core/types";

interface Props { zmanim: Zmanim; tz: string }

const ORDER: { key: keyof Zmanim; labelKey: string }[] = [
  { key: "alot_hashachar_72",  labelKey: "zmanim.alot_hashachar" },
  { key: "misheyakir",         labelKey: "zmanim.misheyakir" },
  { key: "sunrise",            labelKey: "zmanim.sunrise" },
  { key: "sof_zman_shma_mga",  labelKey: "zmanim.sof_zman_shma_mga" },
  { key: "sof_zman_shma_gra",  labelKey: "zmanim.sof_zman_shma_gra" },
  { key: "sof_zman_tfila_gra", labelKey: "zmanim.sof_zman_tfila_gra" },
  { key: "chatzot",            labelKey: "zmanim.chatzot" },
  { key: "mincha_gedola",      labelKey: "zmanim.mincha_gedola" },
  { key: "mincha_ketana",      labelKey: "zmanim.mincha_ketana" },
  { key: "plag_mincha",        labelKey: "zmanim.plag_mincha" },
  { key: "sunset",             labelKey: "zmanim.sunset" },
  { key: "tset_3_stars",       labelKey: "zmanim.tset_3_stars" },
];

export function ZmanimScreen({ zmanim, tz }: Props) {
  const { t } = useTranslation();
  return (
    <div className="h-full p-6 flex flex-col gap-2 overflow-hidden" data-testid="zmanim-list" style={{ fontSize: 22 }}>
      <h2 style={{ fontSize: 28, fontWeight: 700, opacity: 0.85 }}>{t("zmanim.title")}</h2>
      <ul className="flex flex-col gap-1">
        {ORDER.map(({ key, labelKey }) => {
          const v = zmanim[key];
          return (
            <li key={key} className="flex justify-between border-b border-white/10 py-0.5">
              <span>{t(labelKey)}</span>
              <span className="tabular-nums opacity-80">{formatTime(v, tz)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
