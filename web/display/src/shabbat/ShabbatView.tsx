import { useTranslation } from "react-i18next";
import { formatTime } from "@/core/time";

interface Props {
  parasha: string;
  candleLighting: string; // ISO-8601
  havdalah: string;
  tz?: string;
  /** « shabbat », « pesach »… choisit l'image de fond. */
  occasion?: string;
  greeting?: string;
  endLabel?: string;
}

export function ShabbatView({ parasha, candleLighting, havdalah, tz, occasion = "shabbat", greeting, endLabel }: Props) {
  const { t } = useTranslation();
  return (
    <div data-testid="shabbat-view" className="shabbat-view" data-occasion={occasion}>
      <div className="shabbat-text">
        <div className="display shabbat-heading">{greeting ?? t("shabbat.heading", "Chabbat Chalom")}</div>
        <div className="display shabbat-title">{parasha}</div>
        <div className="shabbat-times">
          <div><span>{t("shabbat.candle", "Allumage")}</span><span className="num">{formatTime(candleLighting, tz)}</span></div>
          <div><span>{endLabel ?? t("shabbat.havdalah", "Sortie")}</span><span className="num">{formatTime(havdalah, tz)}</span></div>
        </div>
      </div>
    </div>
  );
}
