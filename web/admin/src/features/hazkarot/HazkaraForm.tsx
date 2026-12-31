import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { messageOf } from "@/lib/errors";
import { formatHebrewKey, MONTHS, monthName, parseHebrewKey } from "@/lib/hebrew";
import { HebrewDateInput } from "@/components/HebrewDateInput";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { Hazkara, HazkaraInput } from "./useHazkarot";

interface Props {
  open: boolean;
  initial: Hazkara | null;
  onClose: () => void;
  onSubmit: (input: HazkaraInput) => Promise<void>;
}

/** Numéro du contrat : 1 = Nissan … 12 = Adar ou Adar I, 13 = Adar II. */
const monthNumber = (name: string) => (name === "Adar" ? 12 : (MONTHS as readonly string[]).indexOf(name) + 1);

export function HazkaraForm({ open, initial, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? "");
  const [male, setMale] = useState(initial?.male ?? true);
  const [parents, setParents] = useState(initial?.parents ?? "");
  const [date, setDate] = useState(initial ? formatHebrewKey({ year: initial.death.year, month: monthName(initial.death.month, initial.death.year), day: initial.death.day }) : "");
  const [adarRule, setAdarRule] = useState<HazkaraInput["adar_rule"]>(initial?.adar_rule ?? "first");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const death = parseHebrewKey(date);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) { setError(t("errors.required")); return; }
    if (!death?.year) { setError(t("errors.date_required")); return; }
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        male,
        parents: parents.trim(),
        death: { year: death.year, month: monthNumber(death.month), day: death.day },
        adar_rule: adarRule,
        always_shown: initial?.always_shown ?? false,
      });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={t(initial ? "hazkarot.edit" : "hazkarot.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="hazkara-form">
        <div className="space-y-1">
          <Label htmlFor="hz-name">{t("hazkarot.fields.name")}</Label>
          <Input id="hz-name" dir="auto" maxLength={200} required value={name} onChange={(e) => setName(e.target.value)} data-testid="hz-name" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="hz-gender">{t("hazkarot.fields.gender")}</Label>
            <NativeSelect id="hz-gender" value={male ? "m" : "f"} onChange={(e) => setMale(e.target.value === "m")} data-testid="hz-gender">
              <option value="m">{t("hazkarot.male")}</option>
              <option value="f">{t("hazkarot.female")}</option>
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="hz-parents">{t("hazkarot.fields.parents")}</Label>
            <Input id="hz-parents" dir="auto" maxLength={200} value={parents} onChange={(e) => setParents(e.target.value)} data-testid="hz-parents" />
          </div>
        </div>
        <fieldset className="border rounded-md p-3 space-y-3">
          <legend className="text-sm font-medium px-1">{t("hazkarot.fields.death")}</legend>
          <HebrewDateInput value={date} onChange={setDate} yearRequired sunset="start" testId="hz" />
          <p className="text-xs text-muted-foreground">{t("hazkarot.sunset_hint")}</p>
        </fieldset>
        {death?.month === "Adar" && (
          <div className="space-y-1">
            <Label htmlFor="hz-adar">{t("hazkarot.fields.adar_rule")}</Label>
            <NativeSelect id="hz-adar" value={adarRule} onChange={(e) => setAdarRule(e.target.value as HazkaraInput["adar_rule"])} data-testid="hz-adar">
              {(["first", "second", "both"] as const).map((r) => <option key={r} value={r}>{t(`hazkarot.adar_rules.${r}`)}</option>)}
            </NativeSelect>
          </div>
        )}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="hz-save">{submitting ? t("app.loading") : t("common.save")}</Button>
        </div>
      </form>
    </FormDialog>
  );
}
