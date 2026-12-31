import { useTranslation } from "react-i18next";
import { NativeSelect } from "@/components/ui/select";

const DAILY = "FREQ=DAILY";
const WEEKLY = "FREQ=WEEKLY;BYDAY=";
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Texte lisible d'une récurrence ; une règle inconnue est rendue telle quelle. */
export function recurrenceLabel(rule: string, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (rule === DAILY) return t("halakha.recurrence.daily");
  const day = DAYS.indexOf(rule.replace(WEEKLY, ""));
  return rule.startsWith(WEEKLY) && day >= 0 ? t("halakha.recurrence.weekly", { day: t(`weekdays.${day}`) }) : rule;
}

/** Les récurrences que la box sait afficher : chaque jour, ou un jour de la semaine. */
export function RecurrenceSelect({ value, onChange }: { value: string; onChange: (rule: string) => void }) {
  const { t } = useTranslation();
  const rules = [DAILY, ...DAYS.map((d) => WEEKLY + d)];
  return (
    <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("halakha.when.recurrence")} data-testid="hl-recurrence">
      {(rules.includes(value) ? rules : [value, ...rules]).map((r) => <option key={r} value={r}>{recurrenceLabel(r, t)}</option>)}
    </NativeSelect>
  );
}
