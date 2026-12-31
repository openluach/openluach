import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useContentLanguage } from "@/lib/site";
import { HebrewDateInput, HebrewHint } from "@/components/HebrewDateInput";
import { TextCounter, LONG_TEXT } from "@/components/TextCounter";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import type { Event, EventInput } from "./useEvents";

interface Props {
  open: boolean;
  initial: Event | null;
  onClose: () => void;
  onSubmit: (input: EventInput) => Promise<void>;
}

export function EventForm({ open, initial, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const contentLanguage = useContentLanguage();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [descriptionMd, setDescriptionMd] = useState(initial?.description_md ?? "");
  const [language, setLanguage] = useState(initial?.language ?? contentLanguage);
  const [atCivilDate, setAtCivilDate] = useState(initial?.at_civil_date ?? "");
  const [dateKind, setDateKind] = useState<"civil" | "hebrew">(initial?.at_hebrew_date ? "hebrew" : "civil");
  const [atHebrewDate, setAtHebrewDate] = useState(initial?.at_hebrew_date ?? "");
  const [atTime, setAtTime] = useState(initial?.at_time ?? "");
  const [locationLabel, setLocationLabel] = useState(initial?.location_label ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) { setError(t("errors.required")); return; }
    if (!(dateKind === "civil" ? atCivilDate : atHebrewDate)) { setError(t("errors.date_required")); return; }
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description_md: descriptionMd,
        language,
        at_civil_date: dateKind === "civil" ? atCivilDate : null,
        at_hebrew_date: dateKind === "hebrew" ? atHebrewDate : null,
        at_time: atTime || null,
        location_label: locationLabel,
      });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={initial ? t("events.edit") : t("events.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-3" data-testid="event-form">
        <div className="space-y-1">
          <Label htmlFor="ev-title">{t("events.fields.title")}</Label>
          <Input id="ev-title" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} data-testid="ev-title" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ev-desc">{t("events.fields.description_md")}</Label>
          <Textarea id="ev-desc" dir="auto" value={descriptionMd} onChange={(e) => setDescriptionMd(e.target.value)} data-testid="ev-desc" rows={3} />
          <TextCounter text={descriptionMd} max={LONG_TEXT} testId="ev-count" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="ev-lang">{t("events.fields.language")}</Label>
            <NativeSelect id="ev-lang" value={language} onChange={(e) => setLanguage(e.target.value)} data-testid="ev-lang">
              <option value="fr">FR</option>
              <option value="he">HE</option>
              <option value="en">EN</option>
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ev-date">{t("events.fields.at_civil_date")}</Label>
            <NativeSelect value={dateKind} onChange={(e) => setDateKind(e.target.value as "civil" | "hebrew")}
              aria-label={t("events.fields.at_civil_date")} data-testid="ev-date-kind">
              <option value="civil">{t("hebrew_date.civil")}</option>
              <option value="hebrew">{t("hebrew_date.hebrew")}</option>
            </NativeSelect>
            {dateKind === "civil" && (
              <>
                <Input id="ev-date" type="date" value={atCivilDate} onChange={(e) => setAtCivilDate(e.target.value)} data-testid="ev-date" />
                <HebrewHint date={atCivilDate} />
              </>
            )}
          </div>
        </div>
        {dateKind === "hebrew" && <HebrewDateInput value={atHebrewDate} onChange={setAtHebrewDate} yearRequired={false} evening={atTime !== ""} testId="ev-heb" />}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="ev-time">{t("events.fields.at_time")}</Label>
            <Input id="ev-time" type="time" value={atTime} onChange={(e) => setAtTime(e.target.value)} data-testid="ev-time" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ev-location">{t("events.fields.location_label")}</Label>
            <Input id="ev-location" dir="auto" value={locationLabel} onChange={(e) => setLocationLabel(e.target.value)} data-testid="ev-location" />
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("events.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="ev-save">
            {submitting ? t("app.loading") : t("events.save")}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
