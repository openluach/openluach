import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useBoardPlaces, useBoardZone, useContentLanguage } from "@/lib/site";
import { HebrewHint } from "@/components/HebrewDateInput";
import { HebrewPeriod } from "@/components/HebrewPeriod";
import { ImageField } from "@/components/ImageField";
import { TextCounter, LONG_TEXT } from "@/components/TextCounter";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { ZoneNote } from "@/components/ZoneNote";
import { FormDialog } from "@/components/FormDialog";
import { anchorsFor, SHABBAT } from "@/features/prayers/dayTypes";
import { RelativeFields } from "@/features/prayers/RelativeFields";
import { problemOf, toDraft, toInput, usesMore, type AnnouncementDraft, type MomentDraft } from "./draft";
import { anchorText } from "./period";
import type { Announcement, AnnouncementInput } from "./useAnnouncements";

interface Props {
  open: boolean;
  /** L'annonce à modifier, ou celle dont une nouvelle part si [copy]. */
  initial: Announcement | null;
  copy?: boolean;
  onClose: () => void;
  onSubmit: (input: AnnouncementInput) => Promise<void>;
}

const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Titre, texte, image et quand ; le reste est replié. */
export function AnnouncementForm({ open, initial, copy = false, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const contentLanguage = useContentLanguage();
  const boardZone = useBoardZone();
  const places = useBoardPlaces("announcements");
  const [zone] = useState(boardZone); // le même du début à la fin de la saisie
  const [draft, setDraft] = useState(() => toDraft(initial, contentLanguage, zone));
  const [more, setMore] = useState(() => usesMore(draft));
  const [sending, setSending] = useState(false); // l'image
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set: Setter = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    const problem = problemOf(draft, zone, initial);
    setError(problem && t(problem.key));
    if (problem?.more) setMore(true);
    if (problem) return;
    setSubmitting(true);
    try {
      await onSubmit(toInput(draft, zone, initial));
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  // Un message seul passe toujours ; un panneau ne montre pas les annonces qui prennent toute la place.
  const unseen = places && !draft.hidden && !draft.exclusive && !places.rotation && (draft.full || !places.panel);

  const basics = (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="lang">{t("announcements.fields.language")}</Label>
          <NativeSelect id="lang" value={draft.language} onChange={(e) => set("language", e.target.value)} data-testid="ann-lang">
            <option value="fr">FR</option>
            <option value="he">HE</option>
            <option value="en">EN</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="priority">{t("announcements.fields.priority")}</Label>
          <NativeSelect id="priority" value={draft.priority} onChange={(e) => set("priority", e.target.value as AnnouncementDraft["priority"])} data-testid="ann-priority">
            {(["normal", "important", "urgent"] as const).map((p) => <option key={p} value={p}>{t(`announcements.priorities.${p}`)}</option>)}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="weight">{t("announcements.fields.weight")}</Label>
        <Input id="weight" type="number" min={1} max={5} required value={draft.weight} onChange={(e) => set("weight", e.target.value)} data-testid="ann-weight" />
      </div>
    </>
  );

  return (
    <FormDialog open={open} title={t(copy ? "announcements.copy_title" : initial ? "announcements.edit" : "announcements.new")} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="ann-form"
        onInvalidCapture={(e) => { if ((e.target as Element).closest("details")) setMore(true); }}>
        <div className="space-y-1">
          <Label htmlFor="title">{t("announcements.fields.title")}</Label>
          <Input id="title" dir="auto" value={draft.title} maxLength={200} onChange={(e) => set("title", e.target.value)} data-testid="ann-title" autoFocus required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="body">{t("announcements.fields.body")}</Label>
          <Textarea id="body" dir="auto" value={draft.body} onChange={(e) => set("body", e.target.value)} data-testid="ann-body" rows={4} />
          <TextCounter text={draft.body} max={LONG_TEXT} testId="ann-count" />
        </div>
        <div className="space-y-1">
          <ImageField value={draft.image} onChange={(id) => set("image", id)} onBusy={setSending} testId="ann-image" />
          {draft.image !== null && <Check checked={draft.imageOnly} onChange={(v) => set("imageOnly", v)} testId="ann-image-only" label={t("announcements.image_only")} hint={t("announcements.image_only_hint")} />}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium mb-1">{t("hebrew_date.when")}</legend>
          <NativeSelect value={draft.dates} onChange={(e) => set("dates", e.target.value as AnnouncementDraft["dates"])} aria-label={t("hebrew_date.when")} data-testid="ann-dates">
            <option value="civil">{t("hebrew_date.civil_dates")}</option>
            <option value="hebrew">{t("hebrew_date.hebrew_dates")}</option>
          </NativeSelect>
          {draft.dates === "hebrew" ? (
            <HebrewPeriod from={draft.hebrewFrom} to={draft.hebrewTo} testId="ann-heb" sunset onFrom={(v) => set("hebrewFrom", v)} onTo={(v) => set("hebrewTo", v)} />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="start">{t("announcements.fields.start_at")}</Label>
                  <Input id="start" type="datetime-local" value={draft.startAt} onChange={(e) => set("startAt", e.target.value)} data-testid="ann-start" required />
                  <HebrewHint date={draft.startAt} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="end">{t("announcements.fields.end_at")}</Label>
                  <Input id="end" type="datetime-local" value={draft.endAt} onChange={(e) => set("endAt", e.target.value)} data-testid="ann-end" />
                  <HebrewHint date={draft.endAt} />
                </div>
              </div>
              <ZoneNote zone={zone} />
              <Check checked={draft.yearly} onChange={(v) => set("yearly", v)} testId="ann-yearly" label={t("announcements.yearly")} />
            </>
          )}
        </fieldset>

        <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} className="rounded-md border" data-testid="ann-more">
          <summary className="cursor-pointer px-3 py-3 text-sm font-medium">{t("prayers.more")}</summary>
          <div className="space-y-4 border-t p-3">
            <HoursFields draft={draft} set={set} />
            <DisplayFields draft={draft} set={set} />
            {basics}
          </div>
        </details>

        {unseen && <p className="text-sm text-amber-700" role="status" data-testid="ann-unseen">{t("announcements.unseen")}</p>}
        {error && <p className="text-sm text-destructive" role="alert" data-testid="ann-error">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("announcements.cancel")}</Button>
          <Button type="submit" disabled={submitting || sending} data-testid="ann-save">{submitting ? t("app.loading") : t("announcements.save")}</Button>
        </div>
      </form>
    </FormDialog>
  );
}

type Setter = <K extends keyof AnnouncementDraft>(key: K, value: AnnouncementDraft[K]) => void;

function Check({ checked, onChange, label, hint, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId: string }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-sm min-h-10">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint && `${testId}-hint`} data-testid={testId} />
        {label}
      </label>
      {hint && <p id={`${testId}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Quels jours et à quelles heures, à l'intérieur de la période. */
function HoursFields({ draft: d, set }: { draft: AnnouncementDraft; set: Setter }) {
  const { t } = useTranslation();
  const day = (value: number, onChange: (day: number) => void, side: "from" | "to") => (
    <NativeSelect value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={t("prayers.fields.day")} data-testid={`ann-${side}-day`}>
      {DAYS.map((n) => <option key={n} value={n}>{t(`weekdays.${n}`)}</option>)}
    </NativeSelect>
  );
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium mb-1">{t("announcements.hours")}</legend>
      <NativeSelect value={d.daily} onChange={(e) => set("daily", e.target.value as AnnouncementDraft["daily"])} aria-label={t("announcements.hours")} data-testid="ann-daily">
        {(["all", "hours", "weekly"] as const).map((k) => <option key={k} value={k}>{t(`announcements.daily.${k}`)}</option>)}
      </NativeSelect>
      {d.daily === "hours" && (
        <>
          <MomentFields id="ann-from" legend={t("announcements.from")} value={d.hours.from} onChange={(from) => set("hours", { ...d.hours, from })} />
          <MomentFields id="ann-to" legend={t("announcements.to")} value={d.hours.to} onChange={(to) => set("hours", { ...d.hours, to })} />
          <p className="text-xs text-muted-foreground">{t("announcements.overnight_hint")}</p>
        </>
      )}
      {d.daily === "weekly" && (
        <>
          <MomentFields id="ann-from" legend={t("announcements.from")} value={d.weekly.from} onChange={(from) => set("weekly", { ...d.weekly, from })}
            day={day(d.weekly.fromDay, (fromDay) => set("weekly", { ...d.weekly, fromDay }), "from")} />
          <MomentFields id="ann-to" legend={t("announcements.to")} value={d.weekly.to} onChange={(to) => set("weekly", { ...d.weekly, to })}
            day={day(d.weekly.toDay, (toDay) => set("weekly", { ...d.weekly, toDay }), "to")} />
        </>
      )}
      {d.daily !== "weekly" && (
        <div role="group" aria-label={t("prayers.weekdays")} className="space-y-1">
          <p className="text-sm font-medium">{t("prayers.weekdays")}</p>
          <div className="flex flex-wrap gap-x-4">
            {DAYS.map((n) => (
              <label key={n} className="flex items-center gap-2 text-sm min-h-10">
                <input type="checkbox" className="h-5 w-5" checked={d.weekdays.includes(n)} data-testid={`ann-weekday-${n}`}
                  onChange={(e) => set("weekdays", e.target.checked ? [...d.weekdays, n].sort() : d.weekdays.filter((x) => x !== n))} />
                {t(`weekdays.${n}`)}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("prayers.weekdays_hint")}</p>
        </div>
      )}
    </fieldset>
  );
}

interface MomentProps {
  id: string;
  legend: string;
  value: MomentDraft;
  onChange: (value: MomentDraft) => void;
  day?: React.ReactNode;
}

function MomentFields({ id, legend, value: m, onChange, day }: MomentProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="rounded-md border p-3 space-y-3">
      <legend className="text-sm px-1">{legend}</legend>
      {day}
      <NativeSelect value={m.kind} onChange={(e) => onChange({ ...m, kind: e.target.value as MomentDraft["kind"] })} aria-label={t("prayers.fields.time_kind")} data-testid={`${id}-kind`}>
        <option value="fixed">{t("prayers.time_kinds.fixed")}</option>
        <option value="relative">{t("prayers.time_kinds.relative")}</option>
      </NativeSelect>
      {m.kind === "fixed" ? (
        <Input type="time" required value={m.time} onChange={(e) => onChange({ ...m, time: e.target.value })} aria-label={t("prayers.fields.time")} data-testid={`${id}-time`} />
      ) : (
        // Les repères de Chabbat, sans « Chabbat précédent ».
        <RelativeFields id={id} value={m} anchors={anchorsFor(SHABBAT, m.anchor)} label={(a) => anchorText(a, t)} onChange={(change) => onChange({ ...m, ...change })} />
      )}
    </fieldset>
  );
}

function DisplayFields({ draft: d, set }: { draft: AnnouncementDraft; set: Setter }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor="ann-seconds">{t("announcements.seconds")}</Label>
        <Input id="ann-seconds" type="number" inputMode="numeric" min={5} max={120} step={1} value={d.seconds} onChange={(e) => set("seconds", e.target.value)} aria-describedby="ann-seconds-hint" data-testid="ann-seconds" />
        <p id="ann-seconds-hint" className="text-xs text-muted-foreground">{t("announcements.seconds_hint")}</p>
      </div>
      <Check checked={d.full} onChange={(v) => set("full", v)} testId="ann-full" label={t("announcements.full")} />
      <Check checked={d.exclusive} onChange={(v) => set("exclusive", v)} testId="ann-exclusive" label={t("announcements.exclusive")} />
      {d.exclusive && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900" role="status" data-testid="ann-exclusive-warning">{t("announcements.exclusive_warning")}</p>}
      <Check checked={d.hidden} onChange={(v) => set("hidden", v)} testId="ann-hidden" label={t("announcements.hidden")} />
    </div>
  );
}
