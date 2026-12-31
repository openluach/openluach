import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useContentLanguage } from "@/lib/site";
import { HebrewDateInput, HebrewHint } from "@/components/HebrewDateInput";
import { RecurrenceSelect } from "./RecurrenceSelect";
import { TextCounter, LONG_TEXT } from "@/components/TextCounter";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import type { Halakha, HalakhaInput } from "./useHalakha";

interface Props {
  open: boolean;
  initial: Halakha | null;
  onClose: () => void;
  onSubmit: (input: HalakhaInput) => Promise<void>;
}

type WhenKind = "always" | "civil" | "hebrew" | "recurrence";

export function HalakhaForm({ open, initial, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const contentLanguage = useContentLanguage();
  const initWhen: WhenKind = initial?.for_date_civil ? "civil"
    : initial?.for_date_hebrew ? "hebrew"
    : initial?.recurrence_rule ? "recurrence" : "always";
  const [textMd, setTextMd] = useState(initial?.text_md ?? "");
  const [language, setLanguage] = useState(initial?.language ?? contentLanguage);
  const [sourceLabel, setSourceLabel] = useState(initial?.source_label ?? "");
  const [priority, setPriority] = useState(initial?.priority ?? 1);
  const [whenKind, setWhenKind] = useState<WhenKind>(initWhen);
  const [civilDate, setCivilDate] = useState(initial?.for_date_civil ?? "");
  const [hebrewDate, setHebrewDate] = useState(initial?.for_date_hebrew ?? "");
  const [recurrence, setRecurrence] = useState(initial?.recurrence_rule ?? "FREQ=DAILY");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!textMd.trim()) { setError(t("errors.required")); return; }
    const chosen = { always: "always", civil: civilDate, hebrew: hebrewDate, recurrence }[whenKind];
    if (!chosen) { setError(t("errors.date_required")); return; }
    setSubmitting(true);
    try {
      await onSubmit({
        text_md: textMd.trim(),
        language,
        source_label: sourceLabel,
        priority,
        for_date_civil: whenKind === "civil" ? (civilDate || null) : null,
        for_date_hebrew: whenKind === "hebrew" ? (hebrewDate || null) : null,
        recurrence_rule: whenKind === "recurrence" ? (recurrence || null) : null,
      });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={initial ? t("halakha.edit") : t("halakha.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-3" data-testid="halakha-form">
        <div className="space-y-1">
          <Label htmlFor="hl-text">{t("halakha.fields.text_md")}</Label>
          <Textarea id="hl-text" dir="auto" value={textMd} onChange={(e) => setTextMd(e.target.value)} data-testid="hl-text" rows={5} required />
          <TextCounter text={textMd} max={LONG_TEXT} testId="hl-count" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="hl-lang">{t("halakha.fields.language")}</Label>
            <NativeSelect id="hl-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="fr">FR</option>
              <option value="he">HE</option>
              <option value="en">EN</option>
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="hl-source">{t("halakha.fields.source_label")}</Label>
            <Input id="hl-source" dir="auto" value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} data-testid="hl-source" />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="hl-priority">{t("halakha.fields.priority")}</Label>
          <Input id="hl-priority" type="number" min={1} max={99} value={priority} onChange={(e) => setPriority(Number(e.target.value))} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hl-when">{t("halakha.fields.when")}</Label>
          <NativeSelect id="hl-when" value={whenKind} onChange={(e) => setWhenKind(e.target.value as WhenKind)} data-testid="hl-when-kind">
            <option value="always">{t("hebrew_date.always")}</option>
            <option value="civil">{t("halakha.when.civil")}</option>
            <option value="hebrew">{t("halakha.when.hebrew")}</option>
            <option value="recurrence">{t("halakha.when.recurrence")}</option>
          </NativeSelect>
          {whenKind === "civil" && (
            <>
              <Input type="date" value={civilDate} onChange={(e) => setCivilDate(e.target.value)} data-testid="hl-civil-date" />
              <HebrewHint date={civilDate} />
            </>
          )}
          {whenKind === "hebrew" && (
            <HebrewDateInput value={hebrewDate} onChange={setHebrewDate} yearRequired={false} sunset="start" testId="hl-heb" />
          )}
          {whenKind === "recurrence" && <RecurrenceSelect value={recurrence} onChange={setRecurrence} />}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("halakha.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="hl-save">
            {submitting ? t("app.loading") : t("halakha.save")}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
