import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Trash2 } from "lucide-react";
import { messageOf } from "@/lib/errors";
import { HebrewHint } from "@/components/HebrewDateInput";
import { HebrewPeriod, hebrewPeriodProblem } from "@/components/HebrewPeriod";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { useBoardInIsrael } from "@/lib/site";
import { anchorKey, anchorsFor, DAY_CODES, DAY_GROUPS, dayName, existsIn, isHoliday, isShofar, isSpecial, presetsOf, SHABBAT, spansWeek, WEEKDAY } from "./dayTypes";
import {
  chooseDay, chooseName, draftOnEve, hasReference, hasRelative, MAX_TIMES, newMinyan, PERIODS, ROUNDINGS, toDraft, toInput, usesMore, type MinyanDraft, type PrayerDraft,
} from "./draft";
import { RelativeFields } from "./RelativeFields";
import type { Prayer, PrayerInput } from "./usePrayers";

/** « Autre nom » dans la liste ; aucun nom prêt ne s'appelle ainsi. */
const FREE = "*";
const CLASSES = ["דף יומי", "שיעור"];

interface Props {
  open: boolean;
  initial: Prayer | null;
  /** Type de jour proposé pour un nouvel office. */
  dayCode?: number;
  /** Ajouter un cours et non un office. */
  isClass?: boolean;
  onClose: () => void;
  onSubmit: (input: PrayerInput) => Promise<void>;
}

/** Le jour, le nom et l'heure d'abord ; le reste est replié. */
export function PrayerForm({ open, initial, dayCode, isClass = false, onClose, onSubmit }: Props) {
  const { t } = useTranslation();
  const israel = useBoardInIsrael();
  const [draft, setDraft] = useState(() => toDraft(initial, dayCode, isClass));
  const [more, setMore] = useState(() => usesMore(draft));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof PrayerDraft>(key: K, value: PrayerDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setMinyan = (key: number, change: Partial<MinyanDraft>) =>
    setDraft((d) => ({ ...d, minyanim: d.minyanim.map((m) => (m.key === key ? { ...m, ...change } : m)) }));

  const teacher = useSticky(draft.teacher !== "") || draft.isClass;
  const single = draft.minyanim.length === 1;
  const onEve = draftOnEve(draft);
  // Un type d'ailleurs, ou inconnu, reste visible s'il est déjà celui de l'office.
  const listed = (code: number) => existsIn(code, israel) || code === draft.dayCode || code === initial?.day_code;
  const unknown = [...new Set([initial?.day_code, draft.dayCode])].filter((c) => c !== undefined && !DAY_CODES.includes(c)) as number[];

  /** Un nom prêt peut remplir des réglages repliés : on les montre. */
  function apply(next: PrayerDraft) {
    setDraft(next);
    if (usesMore(next)) setMore(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const missingTime = draft.minyanim.some((m) => m.kind === "fixed" && (!m.winter || (m.seasonal && !m.summer)));
    if (!draft.service.trim() || missingTime || draft.period === "ask") { setError(t("errors.required")); return; }
    const hebrewProblem = draft.dates === "hebrew" ? hebrewPeriodProblem(draft.hebrewFrom, draft.hebrewTo) : null;
    if (hebrewProblem) { setError(t(hebrewProblem)); setMore(true); return; }
    if (draft.dates === "civil" && draft.validFrom && draft.validTo && draft.validTo < draft.validFrom) { setError(t("errors.end_before_start")); setMore(true); return; }
    setSubmitting(true);
    try {
      await onSubmit(toInput(draft));
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormDialog open={open} title={t(`${draft.isClass ? "classes" : "prayers"}.${initial ? "edit" : "new"}`)} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="prayer-form"
        onInvalidCapture={(e) => { if ((e.target as Element).closest("details")) setMore(true); }}>
        <div className={initial ? "grid grid-cols-[1.6fr_1fr] gap-3" : undefined}>
          <div className="space-y-1 min-w-0">
            <Label htmlFor="pr-day">{t("prayers.fields.day")}</Label>
            <NativeSelect id="pr-day" value={draft.dayCode} onChange={(e) => apply(chooseDay(draft, Number(e.target.value)))} data-testid="pr-day">
              {DAY_GROUPS.map((g) => (
                <optgroup key={g.key} label={t(`prayers.groups.${g.key}`)}>
                  {g.codes.filter(listed).map((c) => <option key={c} value={c}>{dayName(c, t)}</option>)}
                </optgroup>
              ))}
              {unknown.map((c) => <option key={c} value={c}>{dayName(c, t)}</option>)}
            </NativeSelect>
          </div>
          {initial && (
            <div className="space-y-1 min-w-0">
              <Label htmlFor="pr-class">{t("prayers.fields.kind")}</Label>
              <NativeSelect id="pr-class" value={draft.isClass ? "class" : "prayer"} data-testid="pr-class"
                onChange={(e) => apply({ ...draft, isClass: e.target.value === "class", freeName: draft.service !== "" && !presetsOf(draft.dayCode).some((p) => p.name === draft.service) })}>
                <option value="prayer">{t("prayers.kinds.prayer")}</option>
                <option value="class">{t("prayers.kinds.class")}</option>
              </NativeSelect>
            </div>
          )}
        </div>

        {initial && draft.isClass !== initial.is_class && (
          <p className="text-xs text-muted-foreground" role="status" data-testid="pr-moves">{t(draft.isClass ? "classes.moves_here" : "classes.moves_away")}</p>
        )}

        {isSpecial(draft.dayCode) && (!draft.isClass || isHoliday(draft.dayCode)) && (
          <p className="text-xs text-muted-foreground" data-testid="pr-day-note">{t(isHoliday(draft.dayCode) ? "prayers.holiday_only" : "prayers.special_replaces")}</p>
        )}

        <div className="space-y-2">
          <Label htmlFor={draft.isClass ? "pr-service" : "pr-name"}>{t(draft.isClass ? "classes.subject" : "prayers.fields.service")}</Label>
          {!draft.isClass && (
            <NativeSelect id="pr-name" required value={draft.freeName ? FREE : draft.service} data-testid="pr-name"
              onChange={(e) => apply(chooseName(draft, e.target.value === FREE ? null : e.target.value))}>
              <option value="" disabled>{t("prayers.choose")}</option>
              {presetsOf(draft.dayCode).map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              <option value={FREE}>{t("prayers.free_name")}</option>
            </NativeSelect>
          )}
          {(draft.isClass || draft.freeName) && (
            <>
              <Input id="pr-service" dir="auto" list={draft.isClass ? "pr-classes" : undefined} maxLength={200} required value={draft.service}
                aria-label={draft.isClass ? undefined : t("prayers.free_name_label")} placeholder={draft.isClass ? undefined : t("prayers.free_name_label")}
                onChange={(e) => set("service", e.target.value)} data-testid="pr-service" />
              <datalist id="pr-classes">{CLASSES.map((c) => <option key={c} value={c} />)}</datalist>
            </>
          )}
          {isSpecial(draft.dayCode) && !onEve && isShofar(draft.service) && <p className="text-xs text-muted-foreground" data-testid="pr-shofar">{t("prayers.shofar_shabbat")}</p>}
          {draft.period === "ask" && (
            <div className="space-y-1">
              <Label htmlFor="pr-ask">{t("prayers.period")}</Label>
              <PeriodSelect id="pr-ask" value="ask" onChange={(period) => { set("period", period); setMore(true); }} />
            </div>
          )}
          {draft.dayCode !== WEEKDAY && (
            <label className="flex items-center gap-2 text-sm min-h-10">
              <input type="checkbox" role="switch" className="h-5 w-5 shrink-0" checked={onEve} onChange={(e) => set("eve", e.target.checked)} data-testid="pr-eve" />
              {t(draft.dayCode === SHABBAT ? "prayers.eve_shabbat" : "prayers.eve")}
            </label>
          )}
        </div>

        {teacher && (
          <div className="space-y-1">
            <Label htmlFor="pr-teacher">{t("classes.teacher")}</Label>
            <Input id="pr-teacher" dir="auto" maxLength={200} value={draft.teacher} onChange={(e) => set("teacher", e.target.value)} data-testid="pr-teacher" />
          </div>
        )}
        {draft.isClass && <WeekdayFields draft={draft} set={set} />}

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium mb-2">{t(draft.isClass ? "classes.times" : "prayers.fields.times")}</legend>
          {draft.minyanim.map((m, i) => (
            <MinyanFields key={m.key} minyan={m} index={i} dayCode={draft.dayCode} onEve={onEve} single={single} onChange={(c) => setMinyan(m.key, c)}
              onRemove={!single ? () => set("minyanim", draft.minyanim.filter((x) => x.key !== m.key)) : undefined} />
          ))}
          {draft.minyanim.length < MAX_TIMES && draft.minyanim[0].kind !== "none" && (
            <Button type="button" variant="outline" size="sm" onClick={() => set("minyanim", [...draft.minyanim, newMinyan()])} data-testid="pr-add">
              <Plus className="h-4 w-4 me-1" />{t("prayers.add_time")}
            </Button>
          )}
        </fieldset>

        {draft.isClass && <DetailFields draft={draft} set={set} />}

        <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} className="rounded-md border" data-testid="pr-more">
          <summary className="cursor-pointer px-3 py-3 text-sm font-medium">{t("prayers.more")}</summary>
          <MoreFields draft={draft} set={set} />
        </details>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={submitting} data-testid="pr-save">{submitting ? t("app.loading") : t("common.save")}</Button>
        </div>
      </form>
    </FormDialog>
  );
}

/** Reste vrai une fois qu'il l'a été : un réglage ne disparaît pas sous le doigt quand on le remet à zéro. */
function useSticky(value: boolean): boolean {
  const [seen, setSeen] = useState(value);
  if (value && !seen) setSeen(true);
  return value || seen;
}

type Setter = <K extends keyof PrayerDraft>(key: K, value: PrayerDraft[K]) => void;

function PeriodSelect({ id, value, onChange }: { id: string; value: PrayerDraft["period"]; onChange: (period: PrayerDraft["period"]) => void }) {
  const { t } = useTranslation();
  return (
    <NativeSelect id={id} required value={value === "ask" ? "" : value ?? "all"} data-testid={id}
      onChange={(e) => onChange(e.target.value === "all" ? null : (e.target.value as PrayerDraft["period"]))}>
      {value === "ask" && <option value="" disabled>{t("prayers.choose")}</option>}
      {["all", ...PERIODS].map((p) => <option key={p} value={p}>{t(`prayers.periods.${p}`)}</option>)}
    </NativeSelect>
  );
}

/** Seulement certains jours de la semaine. */
function WeekdayFields({ draft: d, set }: { draft: PrayerDraft; set: Setter }) {
  const { t } = useTranslation();
  if (!spansWeek(d.dayCode)) return null;
  const days = [0, 1, 2, 3, 4, 5, 6].filter((day) => day !== 6 || d.dayCode !== WEEKDAY || d.weekdays.includes(6));
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{t("prayers.weekdays")}</legend>
      <div className="flex flex-wrap gap-x-4">
        {days.map((day) => (
          <label key={day} className="flex items-center gap-2 text-sm min-h-10">
            <input type="checkbox" className="h-5 w-5" checked={d.weekdays.includes(day)} data-testid={`pr-weekday-${day}`}
              onChange={(e) => set("weekdays", e.target.checked ? [...d.weekdays, day].sort() : d.weekdays.filter((x) => x !== day))} />
            {t(`weekdays.${day}`)}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("prayers.weekdays_hint")}</p>
    </fieldset>
  );
}

/** Ce qui s'affiche sous le nom. */
function DetailFields({ draft: d, set }: { draft: PrayerDraft; set: Setter }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="pr-description">{t(d.isClass ? "classes.place" : "prayers.description")}</Label>
        <Input id="pr-description" dir="auto" maxLength={200} value={d.description} onChange={(e) => set("description", e.target.value)} aria-describedby={d.isClass ? undefined : "pr-description-hint"} data-testid="pr-description" />
        {!d.isClass && <p id="pr-description-hint" className="text-xs text-muted-foreground">{t("prayers.description_hint")}</p>}
      </div>
      <div className="space-y-1">
        <Label htmlFor="pr-length">{t("prayers.length")}</Label>
        <Input id="pr-length" type="number" inputMode="numeric" min={1} max={600} step={1} value={d.length} onChange={(e) => set("length", e.target.value)} data-testid="pr-length" />
      </div>
    </>
  );
}

/** Ce dont on a rarement besoin. Seuls les réglages utiles pour ce jour sont montrés. */
function MoreFields({ draft: d, set }: { draft: PrayerDraft; set: Setter }) {
  const { t } = useTranslation();
  const relative = hasRelative(d);
  const reference = useSticky(d.dayCode === SHABBAT && hasReference(d)) && d.dayCode === SHABBAT;
  const period = useSticky(d.period !== null);
  const rosh = useSticky(d.roshChodeshOnly);
  return (
    <div className="space-y-4 border-t p-3">
      {relative && (
        <div className="space-y-1">
          <Label htmlFor="pr-rounding">{t("prayers.fields.rounding")}</Label>
          <NativeSelect id="pr-rounding" value={d.rounding} onChange={(e) => set("rounding", e.target.value as PrayerDraft["rounding"])} data-testid="pr-rounding">
            {ROUNDINGS.map((r) => <option key={r} value={r}>{t(`prayers.roundings.${r}`)}</option>)}
          </NativeSelect>
        </div>
      )}
      {relative && (spansWeek(d.dayCode) || reference) && (
        <div className="space-y-1">
          <Label htmlFor="pr-ref">{t("prayers.fields.reference_day")}</Label>
          <NativeSelect id="pr-ref" value={d.reference} onChange={(e) => set("reference", e.target.value)} data-testid="pr-ref">
            <option value="">{t("prayers.same_day")}</option>
            {spansWeek(d.dayCode) && ["earliest", "latest"].map((r) => <option key={r} value={r}>{t(`prayers.reference_${r}`)}</option>)}
            {[0, 1, 2, 3, 4, 5, 6].map((day) => <option key={day} value={day}>{t(`weekdays.${day}`)}</option>)}
          </NativeSelect>
          <p className="text-xs text-muted-foreground">{t("prayers.reference_hint")}</p>
        </div>
      )}
      {!d.isClass && <WeekdayFields draft={d} set={set} />}
      {d.period !== "ask" && (d.dayCode === WEEKDAY || period) && (
        <div className="space-y-1">
          <Label htmlFor="pr-period">{t("prayers.period")}</Label>
          <PeriodSelect id="pr-period" value={d.period} onChange={(period) => set("period", period)} />
        </div>
      )}
      {(!isSpecial(d.dayCode) || d.dayCode === 9 || rosh) && (
        <label className="flex items-center gap-2 text-sm min-h-10">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={d.roshChodeshOnly} onChange={(e) => set("roshChodeshOnly", e.target.checked)} data-testid="pr-rosh" />
          {t("prayers.fields.rosh_chodesh_only")}
        </label>
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium mb-1">{t("prayers.fields.period")}</legend>
        <NativeSelect value={d.dates} onChange={(e) => set("dates", e.target.value as PrayerDraft["dates"])} aria-label={t("prayers.fields.period")} data-testid="pr-dates">
          <option value="civil">{t("hebrew_date.civil_dates")}</option>
          <option value="hebrew">{t("hebrew_date.hebrew_dates")}</option>
        </NativeSelect>
        {d.dates === "hebrew" ? (
          <HebrewPeriod from={d.hebrewFrom} to={d.hebrewTo} sunset testId="pr-heb" onFrom={(v) => set("hebrewFrom", v)} onTo={(v) => set("hebrewTo", v)} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="pr-from">{t("prayers.fields.valid_from")}</Label>
              <Input id="pr-from" type="date" value={d.validFrom} onChange={(e) => set("validFrom", e.target.value)} data-testid="pr-from" />
              <HebrewHint date={d.validFrom} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pr-to">{t("prayers.fields.valid_to")}</Label>
              <Input id="pr-to" type="date" value={d.validTo} onChange={(e) => set("validTo", e.target.value)} data-testid="pr-to" />
              <HebrewHint date={d.validTo} />
            </div>
          </div>
        )}
      </fieldset>
      {!d.isClass && <DetailFields draft={d} set={set} />}
      {isSpecial(d.dayCode) && (
        <div className="space-y-1">
          <Label htmlFor="pr-before">{t("prayers.days_before")}</Label>
          <NativeSelect id="pr-before" value={d.daysBefore ?? ""} onChange={(e) => set("daysBefore", e.target.value === "" ? null : Number(e.target.value))} data-testid="pr-before">
            <option value="">{t("prayers.days_before_default")}</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{t("prayers.days_before_n", { count: n })}</option>)}
          </NativeSelect>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm min-h-10">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={d.hidden} onChange={(e) => set("hidden", e.target.checked)} data-testid="pr-hidden" />
        {t(d.isClass ? "classes.hidden" : "prayers.hidden")}
      </label>
    </div>
  );
}

interface MinyanProps {
  minyan: MinyanDraft;
  index: number;
  dayCode: number;
  onEve: boolean;
  /** Le seul horaire : il peut être « sans heure ». */
  single: boolean;
  onChange: (change: Partial<MinyanDraft>) => void;
  onRemove?: () => void;
}

function MinyanFields({ minyan: m, index, dayCode, onEve, single, onChange, onRemove }: MinyanProps) {
  const { t } = useTranslation();
  const id = `pr-time-${index}`;
  // Hors semaine et Chabbat, une fête tombe toujours à la même saison.
  const canVary = useSticky(m.seasonal) || !isSpecial(dayCode);
  return (
    <div className="rounded-md border p-3 space-y-3" data-testid={id}>
      <div className="flex gap-2">
        <NativeSelect value={m.kind} onChange={(e) => onChange({ kind: e.target.value as MinyanDraft["kind"] })} aria-label={t("prayers.fields.time_kind")} data-testid={`${id}-kind`}>
          <option value="fixed">{t("prayers.time_kinds.fixed")}</option>
          <option value="relative">{t("prayers.time_kinds.relative")}</option>
          {single && <option value="none">{t("prayers.time_kinds.none")}</option>}
        </NativeSelect>
        {onRemove && (
          <Button type="button" variant="ghost" size="icon" className="shrink-0" onClick={onRemove} aria-label={t("prayers.remove_time")} data-testid={`${id}-remove`}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      {m.kind === "fixed" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${id}-winter`}>{t(m.seasonal ? "prayers.fields.winter" : "prayers.fields.time")}</Label>
              <Input id={`${id}-winter`} type="time" required value={m.winter} onChange={(e) => onChange({ winter: e.target.value })} data-testid={`${id}-winter`} />
              {m.oldWinter && !m.winter && <OldTime value={m.oldWinter} />}
            </div>
            {m.seasonal && (
              <div className="space-y-1">
                <Label htmlFor={`${id}-summer`}>{t("prayers.fields.summer")}</Label>
                <Input id={`${id}-summer`} type="time" required value={m.summer} onChange={(e) => onChange({ summer: e.target.value })} data-testid={`${id}-summer`} />
                {m.oldSummer && !m.summer && <OldTime value={m.oldSummer} />}
              </div>
            )}
          </div>
          {canVary && <label className="flex items-center gap-2 text-sm min-h-10">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={m.seasonal} data-testid={`${id}-seasonal`}
              onChange={(e) => onChange({ seasonal: e.target.checked, summer: m.summer || m.winter })} />
            {t("prayers.fields.seasonal")}
          </label>}
        </>
      ) : m.kind === "relative" && (
        <RelativeFields id={id} value={m} anchors={anchorsFor(dayCode, m.anchor)} label={(a) => t(anchorKey(a, dayCode, onEve))} onChange={onChange} />
      )}
    </div>
  );
}

/** L'heure de l'ancien tableau, illisible, pour savoir quoi remettre. */
function OldTime({ value }: { value: string }) {
  const { t } = useTranslation();
  return <p className="text-xs text-amber-700" data-testid="old-time">{t("prayers.old_time")} <bdi>{value}</bdi></p>;
}
