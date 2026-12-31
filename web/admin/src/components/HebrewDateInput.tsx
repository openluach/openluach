import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { formatCivil, toZonedInput } from "@/lib/dates";
import {
  civilAsHebrew, civilToHebrew, completeYear, dayLabel, fitMonth, formatHebrewKey, hebrewToCivil, monthLength, monthNames, parseHebrewKey, yearLabel,
} from "@/lib/hebrew";
import { useBoardZone } from "@/lib/site";

interface Props {
  /** « 5787-Nisan-15 », « Nisan-15 » ou "" (incomplet). */
  value: string;
  onChange: (value: string) => void;
  yearRequired?: boolean;
  /** Pour ce qui suit le jour juif : la date commence la veille au soir, ou finit au coucher du soleil. */
  sunset?: "start" | "end";
  /** Pour une date avec une heure : rappelle qu'une heure du soir tombe la veille. */
  evening?: boolean;
  testId: string;
}

/** Jour, mois et année hébraïques. Sans année, la date revient chaque année. */
export function HebrewDateInput({ value, onChange, yearRequired = false, sunset, evening = false, testId }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "fr";
  const zone = useBoardZone();
  const initial = parseHebrewKey(value);
  const [day, setDay] = useState(initial ? String(initial.day) : "");
  const [pickedMonth, setPickedMonth] = useState(initial?.month ?? "Tishrei");
  const [year, setYear] = useState(initial?.year ? yearLabel(initial.year, lang) : "");
  const [unreadable] = useState(value && !initial ? value : null);
  /** Un Adar I ou II déjà enregistré sans année reste possible. */
  const [stored] = useState(initial?.year === null ? initial.month : null);

  /** Le mois choisi, ramené à ceux de l'année ; "" s'il faut préciser lequel des deux Adar. */
  function monthIn(picked: string, yearText: string): string {
    const y = completeYear(yearText);
    if (y !== null) return fitMonth(picked, y);
    return yearText === "" && picked.startsWith("Adar") && picked !== stored ? "Adar" : picked;
  }

  const month = monthIn(pickedMonth, year);
  const y = completeYear(year);
  const names = monthNames(y);
  const extra = [year === "" ? stored : null, month].filter((m): m is string => !!m && !names.includes(m));
  const months = [...names, ...new Set(extra)];
  const longest = month === "" ? 30 : monthLength(month, y);
  const tooLong = Number(day) > longest;

  /** La date du contrat, ou "" si elle est incomplète ou n'existe pas. */
  function keyOf(dayText: string, picked: string, yearText: string): string {
    const chosenYear = completeYear(yearText);
    const m = monthIn(picked, yearText);
    const complete = dayText !== "" && m !== "" && (chosenYear !== null || (yearText === "" && !yearRequired));
    return complete && Number(dayText) <= monthLength(m, chosenYear) ? formatHebrewKey({ year: chosenYear, month: m, day: Number(dayText) }) : "";
  }

  // Une date enregistrée qui n'existe pas, ou un « Adar » à préciser : ne pas la renvoyer sans choix.
  useEffect(() => { if (initial && keyOf(day, pickedMonth, year) === "") onChange(""); }, []);

  function update(nextDay: string, picked: string, nextYear: string) {
    setDay(nextDay); setPickedMonth(picked); setYear(nextYear);
    onChange(keyOf(nextDay, picked, nextYear));
  }

  const complete = parseHebrewKey(keyOf(day, pickedMonth, year));
  const thisYear = civilToHebrew(toZonedInput(new Date(Date.now()).toISOString(), zone).slice(0, 10))!.year;
  const shownYear = complete?.year ?? thisYear;
  const civil = complete && formatCivil(hebrewToCivil(complete.month, complete.day, shownYear), lang, true);
  const eve = complete && evening && formatCivil(dayBefore(hebrewToCivil(complete.month, complete.day, shownYear)), lang, true);
  const days = Array.from({ length: longest }, (_, i) => String(i + 1));

  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_1.7fr_1.3fr] gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${testId}-day`}>{t("hebrew_date.day")}</Label>
          <NativeSelect id={`${testId}-day`} value={day} onChange={(e) => update(e.target.value, pickedMonth, year)} data-testid={`${testId}-day`}>
            <option value="" disabled>—</option>
            {(tooLong ? [...days, day] : days).map((d) => <option key={d} value={d}>{dayLabel(Number(d), lang)}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${testId}-month`}>{t("hebrew_date.month")}</Label>
          <NativeSelect id={`${testId}-month`} value={month} onChange={(e) => update(day, e.target.value, year)} data-testid={`${testId}-month`}>
            {month === "" && <option value="" disabled>{t("hebrew_date.which_adar")}</option>}
            {months.map((m) => <option key={m} value={m}>{t(`hebrew_months.${m}`)}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${testId}-year`}>{t("hebrew_date.year")}</Label>
          <Input id={`${testId}-year`} dir="auto" inputMode={lang === "he" ? "text" : "numeric"} maxLength={10} autoComplete="off" value={year} placeholder={yearLabel(thisYear, lang)}
            onChange={(e) => update(day, pickedMonth, e.target.value)} data-testid={`${testId}-year`} />
        </div>
      </div>
      {month === "" && <p className="text-xs text-amber-700" role="status">{t("hebrew_date.which_adar")}</p>}
      {tooLong && <p className="text-xs text-amber-700" role="status" data-testid={`${testId}-short`}>{t("hebrew_date.short_month")}</p>}
      {year !== "" && y === null && <p className="text-xs text-muted-foreground">{t("hebrew_date.year_format")}</p>}
      {civil && (
        <p className="text-xs text-muted-foreground" data-testid={`${testId}-civil`}>
          {complete.year === null ? t("hebrew_date.this_year", { year: yearLabel(shownYear, lang), date: civil }) : civil}{sunset && ` · ${t(sunset === "start" ? "hebrew_date.from_eve" : "hebrew_date.until_sunset")}`}
        </p>
      )}
      {eve && <p className="text-xs text-muted-foreground" data-testid={`${testId}-eve`}>{t("hebrew_date.evening_before", { date: eve })}</p>}
      {!yearRequired && year === "" && <p className="text-xs text-muted-foreground">{t("hebrew_date.year_hint")}</p>}
      {unreadable && <p className="text-xs text-destructive">{t("hebrew_date.unreadable", { value: unreadable })}</p>}
    </div>
  );
}

function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/** Sous une date civile, la date hébraïque en journée, avant le coucher du soleil. [date] : « 2027-04-22 », la suite est ignorée. */
export function HebrewHint({ date }: { date: string }) {
  const { t, i18n } = useTranslation();
  const label = civilAsHebrew(date.slice(0, 10), t, i18n.resolvedLanguage ?? "fr");
  return label && <p className="text-xs text-muted-foreground" data-testid="hebrew-hint">{t("hebrew_date.daytime", { date: label })}</p>;
}
