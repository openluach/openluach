import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { NativeSelect } from "@/components/ui/select";
import { HebrewDateInput, HebrewHint } from "@/components/HebrewDateInput";
import { TextCounter, LONG_TEXT } from "@/components/TextCounter";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import type { Sponsor, SponsorInput } from "./useSponsors";

interface Props {
  open: boolean;
  initial: Sponsor | null;
  onClose: () => void;
  onSubmit: (input: SponsorInput) => Promise<void>;
}

export function SponsorForm({ open, initial, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const [sponsorLabel, setSponsorLabel] = useState(initial?.sponsor_label ?? "");
  const [dedicationMd, setDedicationMd] = useState(initial?.dedication_md ?? "");
  const [validDateCivil, setValidDateCivil] = useState(initial?.valid_date_civil ?? "");
  const [validDateHebrew, setValidDateHebrew] = useState(initial?.valid_date_hebrew ?? "");
  const [when, setWhen] = useState<"always" | "civil" | "hebrew">(
    initial?.valid_date_civil ? "civil" : initial?.valid_date_hebrew ? "hebrew" : "always",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!sponsorLabel.trim()) { setError(t("errors.required")); return; }
    if (when !== "always" && !(when === "civil" ? validDateCivil : validDateHebrew)) { setError(t("errors.date_required")); return; }
    setSubmitting(true);
    try {
      await onSubmit({
        sponsor_label: sponsorLabel.trim(),
        dedication_md: dedicationMd,
        valid_date_civil: when === "civil" ? validDateCivil : null,
        valid_date_hebrew: when === "hebrew" ? validDateHebrew : null,
      });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={initial ? t("sponsors.edit") : t("sponsors.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-3" data-testid="sponsor-form">
        <div className="space-y-1">
          <Label htmlFor="sp-label">{t("sponsors.fields.sponsor_label")}</Label>
          <Input id="sp-label" dir="auto" value={sponsorLabel} onChange={(e) => setSponsorLabel(e.target.value)} data-testid="sp-label" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sp-ded">{t("sponsors.fields.dedication_md")}</Label>
          <Textarea id="sp-ded" dir="auto" value={dedicationMd} onChange={(e) => setDedicationMd(e.target.value)} data-testid="sp-ded" rows={3} />
          <TextCounter text={dedicationMd} max={LONG_TEXT} testId="sp-count" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sp-when">{t("hebrew_date.when")}</Label>
          <NativeSelect id="sp-when" value={when} onChange={(e) => setWhen(e.target.value as typeof when)} data-testid="sp-when">
            <option value="always">{t("hebrew_date.always")}</option>
            <option value="civil">{t("hebrew_date.civil")}</option>
            <option value="hebrew">{t("hebrew_date.hebrew")}</option>
          </NativeSelect>
          {when === "civil" && (
            <>
              <Input type="date" aria-label={t("hebrew_date.civil")} value={validDateCivil} onChange={(e) => setValidDateCivil(e.target.value)} data-testid="sp-date-civil" />
              <HebrewHint date={validDateCivil} />
            </>
          )}
          {when === "hebrew" && <HebrewDateInput value={validDateHebrew} onChange={setValidDateHebrew} yearRequired={false} sunset="start" testId="sp-heb" />}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("sponsors.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="sp-save">
            {submitting ? t("app.loading") : t("sponsors.save")}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
