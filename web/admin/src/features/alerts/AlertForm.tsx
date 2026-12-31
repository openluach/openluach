import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { editedInstant, toZonedInput } from "@/lib/dates";
import { useBoardZone, useContentLanguage } from "@/lib/site";
import { TextCounter, ALERT_LINE } from "@/components/TextCounter";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { ZoneNote } from "@/components/ZoneNote";
import { FormDialog } from "@/components/FormDialog";
import type { UrgentAlert, UrgentAlertInput } from "./useAlerts";

interface Props {
  open: boolean;
  initial: UrgentAlert | null;
  onClose: () => void;
  onSubmit: (input: UrgentAlertInput) => Promise<void>;
}

export function AlertForm({ open, initial, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const contentLanguage = useContentLanguage();
  const boardZone = useBoardZone();
  const [zone] = useState(boardZone); // le même du début à la fin de la saisie
  const [message, setMessage] = useState(initial?.message ?? "");
  const [language, setLanguage] = useState(initial?.language ?? contentLanguage);
  const [style, setStyle] = useState<"info" | "warning" | "critical">(initial?.style ?? "info");
  const [startAt, setStartAt] = useState(toZonedInput(initial?.start_at ?? new Date().toISOString(), zone));
  const [expiresAt, setExpiresAt] = useState(toZonedInput(initial?.expires_at ?? new Date(Date.now() + 86_400_000).toISOString(), zone));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!message.trim()) { setError(t("errors.required")); return; }
    if (!startAt || !expiresAt) { setError(t("errors.date_required")); return; }
    const start = editedInstant(startAt, zone, initial?.start_at);
    const end = editedInstant(expiresAt, zone, initial?.expires_at);
    if (end <= start) { setError(t("errors.end_before_start")); return; }
    setSubmitting(true);
    try {
      await onSubmit({
        message: message.trim(),
        language,
        style,
        start_at: start,
        expires_at: end,
      });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={initial ? t("alerts.edit") : t("alerts.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-3" data-testid="alert-form">
        <div className="space-y-1">
          <Label htmlFor="al-msg">{t("alerts.fields.message")}</Label>
          <Input id="al-msg" dir="auto" value={message} onChange={(e) => setMessage(e.target.value)} data-testid="al-msg" required />
          {style !== "critical" && <TextCounter text={message} max={ALERT_LINE} testId="al-count" />}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="al-lang">{t("alerts.fields.language")}</Label>
            <NativeSelect id="al-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="fr">FR</option>
              <option value="he">HE</option>
              <option value="en">EN</option>
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label>{t("alerts.fields.style")}</Label>
            <div className="flex flex-wrap gap-3">
              {(["info", "warning", "critical"] as const).map((s) => (
                <label key={s} className="flex items-center gap-1 text-sm cursor-pointer">
                  <input type="radio" name="alert-style" value={s} checked={style === s} onChange={() => setStyle(s)} />
                  {t(`alerts.styles.${s}`)}
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="al-start">{t("alerts.fields.start_at")}</Label>
            <Input id="al-start" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} data-testid="al-start" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="al-expires">{t("alerts.fields.expires_at")}</Label>
            <Input id="al-expires" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} data-testid="al-expires" required />
          </div>
        </div>
        <ZoneNote zone={zone} />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("alerts.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="al-save">
            {submitting ? t("app.loading") : t("alerts.save")}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
