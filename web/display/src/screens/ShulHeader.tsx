import { useTranslation } from "react-i18next";
import { ClockZone } from "./ClockZone";
import type { CalendarSnapshot } from "@/core/types";

/** Le projet est dédié à sa mémoire : ce texte ne se traduit pas et ne se règle pas. */
const DEDICATION = "לעילוי נשמת הילד נתן יוסף בן יהודית ולירון שמעוני";

interface Props { calendar: CalendarSnapshot; siteName: string; logoUrl: string | null; showSeconds: boolean; tz: string }

/** En-tête : la grande heure au centre, la synagogue et la date d'un côté, la paracha de l'autre. */
export function ShulHeader({ calendar, siteName, logoUrl, showSeconds, tz }: Props) {
  const { t } = useTranslation();
  const hebrew = calendar.hebrew_label ?? `${calendar.hebrew.day} ${calendar.hebrew.month} ${calendar.hebrew.year}`;
  return (
    <div className="shul-header">
      <div className="shul-side">
        <div className={logoUrl ? "shul-name with-logo" : "shul-name"}>
          {logoUrl && <img className="shul-logo" src={logoUrl} alt="" data-testid="site-logo" />}
          <div>
            <div className="display" style={{ fontSize: logoUrl && siteName.length > 16 ? 38 : 50 }}>{siteName}</div>
            <div style={{ fontSize: 34, fontWeight: 500 }}>{hebrew}</div>
          </div>
        </div>
        <div className="dedication" lang="he" dir="rtl">{DEDICATION}</div>
      </div>
      <div className="shul-clock">
        <svg viewBox="0 0 640 190" preserveAspectRatio="none" aria-hidden>
          <path d="M4 0 L62 178 Q66 186 76 186 H564 Q574 186 578 178 L636 0" fill="var(--panel-solid)" stroke="var(--border)" strokeWidth="4" />
          <path d="M20 0 L74 168 Q76 174 84 174 H556 Q564 174 566 168 L620 0" fill="none" stroke="var(--border)" strokeWidth="1.5" />
        </svg>
        <ClockZone showSeconds={showSeconds} sizePx={showSeconds ? 108 : 158} tz={tz} />
      </div>
      <div className="shul-side">
        <div className="display" style={{ fontSize: 50 }}>{calendar.parasha}</div>
        {calendar.omer.in_omer && <div className="shul-study shul-omer">{calendar.omer_label}</div>}
        {calendar.daf_label && <div className="shul-study">{t("shul.daf")} {calendar.daf_label}</div>}
        {calendar.yerushalmi_label && <div className="shul-study minor">{t("shul.yerushalmi")} {calendar.yerushalmi_label}</div>}
      </div>
    </div>
  );
}
