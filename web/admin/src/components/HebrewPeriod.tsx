import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HebrewDateInput } from "@/components/HebrewDateInput";
import { hebrewToCivil, parseHebrewKey } from "@/lib/hebrew";

interface Props {
  from: string;
  to: string;
  onFrom: (from: string) => void;
  onTo: (to: string) => void;
  /** La période suit le jour juif, du soir au coucher du soleil, et non la journée civile. */
  sunset?: boolean;
  testId: string;
}

/** Deux dates hébraïques. Le dernier jour suit le premier tant qu'on n'y touche pas. */
export function HebrewPeriod({ from, to, onFrom, onTo, sunset = false, testId }: Props) {
  const { t } = useTranslation();
  const [follows, setFollows] = useState(from === "" && to === "");
  /** Change quand le premier jour remplit le dernier : le champ repart alors de cette valeur. */
  const [filled, setFilled] = useState("");
  return (
    <div className="space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t("hebrew_date.first_day")}</legend>
        <HebrewDateInput value={from} testId={`${testId}-from`}
          sunset={sunset ? "start" : undefined} onChange={(v) => { onFrom(v); if (follows) { setFilled(v); onTo(v); } }} />
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t("hebrew_date.last_day")}</legend>
        <HebrewDateInput key={filled} value={to} testId={`${testId}-to`} sunset={sunset ? "end" : undefined}
          onChange={(v) => { setFollows(false); onTo(v); }} />
      </fieldset>
      {wraps(from, to) && <p className="text-sm text-amber-700" role="status" data-testid={`${testId}-wraps`}>{t("hebrew_date.wraps")}</p>}
    </div>
  );
}

/** Sans année, un dernier jour placé avant le premier est celui de l'année suivante. */
function wraps(from: string, to: string): boolean {
  const [a, b] = [parseHebrewKey(from), parseHebrewKey(to)];
  const ANY_YEAR = 5787;
  return !!a && !!b && a.year === null && b.year === null && hebrewToCivil(b.month, b.day, ANY_YEAR) < hebrewToCivil(a.month, a.day, ANY_YEAR);
}

/** La clé du message si cette période ne peut pas être enregistrée, sinon null. */
export function hebrewPeriodProblem(from: string, to: string): string | null {
  const [a, b] = [parseHebrewKey(from), parseHebrewKey(to)];
  if (!a || !b) return "errors.date_required";
  if ((a.year === null) !== (b.year === null)) return "errors.hebrew_years";
  if (a.year !== null && b.year !== null && hebrewToCivil(b.month, b.day, b.year) < hebrewToCivil(a.month, a.day, a.year)) return "errors.end_before_start";
  return null;
}
