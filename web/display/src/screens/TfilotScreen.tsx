import { useTranslation } from "react-i18next";
import { formatTime } from "@/core/time";
import type { PrayerEntry, CalendarSnapshot, Zmanim } from "@/core/types";

interface Props {
  entries: PrayerEntry[];
  calendar: CalendarSnapshot;
  zmanim: Zmanim;
  tz: string;
}

function resolveDayType(calendar: CalendarSnapshot, gregorian: Date): string {
  if (calendar.tags.includes("shabbat")) return "shabbat";
  if (calendar.tags.includes("erev_shabbat")) return "erev_shabbat";
  if (calendar.tags.includes("yom_tov")) return "yom_tov";
  if (calendar.tags.includes("erev_yom_tov")) return "erev_yom_tov";
  if (calendar.tags.includes("rosh_chodesh")) return "rosh_chodesh";
  if (calendar.tags.includes("tisha_bav")) return "tisha_bav";
  const dow = gregorian.getDay();
  if (dow === 0) return "sunday_only";
  return "weekday";
}

/** Jours sans horaire propre pour un office : on garde celui de la semaine. */
const WEEKDAY_FALLBACK = ["sunday_only", "erev_shabbat", "erev_yom_tov", "rosh_chodesh", "tisha_bav"];

function entriesFor(entries: PrayerEntry[], service: string, dayType: string): PrayerEntry[] {
  const all = entries.filter((e) => e.service === service);
  const own = all.filter((e) => e.day_type === dayType);
  if (own.length > 0 || !WEEKDAY_FALLBACK.includes(dayType)) return own;
  return all.filter((e) => e.day_type === "weekday");
}

function resolveSpec(entry: PrayerEntry, zmanim: Zmanim, tz: string): string | null {
  const ts = entry.time_spec;
  if (ts.kind === "fixed") return ts.time;
  const anchorISO = ts.anchor === "netz" ? zmanim.sunrise
                  : ts.anchor === "shkia" ? zmanim.sunset
                  : ts.anchor === "tset" ? zmanim.tset_3_stars
                  : null;
  if (!anchorISO) return null;
  const t = new Date(anchorISO);
  t.setMinutes(t.getMinutes() + ts.offset_min);
  return formatTime(t, tz);
}

export function TfilotScreen({ entries = [], calendar, zmanim, tz }: Props) {
  const { t } = useTranslation();
  const dayType = resolveDayType(calendar, new Date(calendar.gregorian));
  // Grouper par service.
  const services = ["shacharit", "mincha", "arvit", "mussaf", "selichot"];
  return (
    <div className="h-full p-6" data-testid="tfilot-list" style={{ fontSize: 26 }}>
      <h2 style={{ fontSize: 30, fontWeight: 700, opacity: 0.85 }}>{t("tfilot.title")}</h2>
      <ul className="flex flex-col gap-3 mt-3">
        {services.map((svc) => {
          const matches = entriesFor(entries, svc, dayType);
          if (matches.length === 0) return null;
          return (
            <li key={svc}>
              <div style={{ fontWeight: 600 }}>{t("tfilot." + svc)}</div>
              <div className="opacity-80 tabular-nums">
                {matches.map((e) => resolveSpec(e, zmanim, tz) ?? "—").join(" · ")}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
