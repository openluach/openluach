import { useTranslation } from "react-i18next";
import { countdownLeft } from "@/core/countdowns";
import { formatTime } from "@/core/time";
import type { ZmanCountdown } from "@/core/types";
import { useClock } from "@/core/useClock";

/** Le soleil monte vers l'horizon et l'atteint à l'heure du netz. */
function Sunrise({ part }: { part: number }) {
  return (
    <svg className="zc-sun" viewBox="0 0 400 130" aria-hidden>
      <defs><clipPath id="zc-sky"><rect x="0" y="0" width="400" height="112" /></clipPath></defs>
      <g clipPath="url(#zc-sky)">
        <circle cx="200" cy={76 + part * 92} r="52" fill="#f7b733" />
        <circle cx="200" cy={76 + part * 92} r="74" fill="#f7b733" opacity="0.22" />
      </g>
      <line x1="20" y1="113" x2="380" y2="113" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

/** Netz, fin du temps du Chema : l'heure et le temps qui reste, lisibles du fond de la salle. */
export function ZmanCountdownScreen({ item, tz }: { item: ZmanCountdown; tz: string }) {
  const { t } = useTranslation();
  const { text, part } = countdownLeft(item, useClock().getTime());
  const netz = item.key === "netz";
  return (
    <div className={`zman-countdown${text ? "" : " passed"}`} data-testid={`countdown-${item.key}`}>
      <div className="zc-title display">{item.title}</div>
      {item.opinion && <div className="zc-opinion">{item.opinion}</div>}
      {netz && <Sunrise part={part} />}
      <div className={text ? "zc-left num" : "zc-left done display"}>{text ?? t(netz ? "shul.countdown.arrived" : "shul.countdown.passed")}</div>
      {!netz && <div className="zc-bar" aria-hidden><div style={{ width: `${part * 100}%` }} /></div>}
      <div className="zc-at">{t("shul.countdown.at")} <span className="num">{formatTime(item.at, tz)}</span></div>
    </div>
  );
}
