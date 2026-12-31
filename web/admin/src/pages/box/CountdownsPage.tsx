import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toZonedInput } from "@/lib/dates";
import { messageOf } from "@/lib/errors";
import { useBoardZone, useFreshSite } from "@/lib/site";
import { LoadError } from "@/components/LoadError";
import { CheckField, MinutesField } from "@/components/SettingFields";
import { ZoneNote } from "@/components/ZoneNote";
import { Button } from "@/components/ui/button";
import {
  MINUTES, moments, NO_CHANGES, problemOf, RANGES, toInput, valuesOf, type Changes, type Flag, type Part, type Values,
} from "@/features/countdowns/draft";
import { useDayTimes } from "@/features/daytimes/useDayTimes";

export default function CountdownsPage() {
  const { t } = useTranslation();
  const { site, version, fresh, error: siteError, reload, save } = useFreshSite();
  const zone = useBoardZone();
  const times = useDayTimes(fresh, version);
  // Seulement ce qu'on a changé ici : le reste suit la box, même modifié ailleurs entre-temps.
  const [changes, setChanges] = useState<Changes>(NO_CHANGES);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const kept = fresh ? site?.countdowns : undefined;
  const input = kept ? toInput(kept, changes) : {};
  const dirty = Object.keys(input).length > 0;
  const blocked = kept && (["netz", "shma"] as const).some((part) => problemOf(part, valuesOf(kept, changes, part)));

  function edit(part: Part, change: Partial<Values>) {
    setChanges((c) => ({ ...c, [part]: { ...c[part], ...change } }));
    setSaved(false);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !dirty || blocked) return;
    setSaving(true);
    setError(null);
    try {
      await save({ countdowns: input });
      setChanges(NO_CHANGES);
      setSaved(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const clock = (iso: string) => toZonedInput(iso, zone).slice(11);
  /** Une phrase par heure suivie : ce que verra la synagogue aujourd'hui avec ces réglages. */
  function summary(part: Part, v: Values) {
    const keys = part === "netz" ? [v.visible ? "sunrise_visible" : "sunrise"] : [v.mga && "sof_zman_shma_mga", v.gra && "sof_zman_shma_gra"].filter((k) => k !== false);
    return keys.map((key) => {
      const item = times.items.find((i) => i.key === key);
      if (!item) return null;
      let text = t("countdowns.no_time");
      if (item.today) {
        const { starts, holds, ends } = moments(item.today, v);
        text = [
          t("countdowns.starts", { time: clock(starts) }),
          holds && t(v.full ? "countdowns.holds_full" : "countdowns.holds_center", { time: clock(holds) }),
          t("countdowns.ends", { time: clock(ends) }),
        ].filter(Boolean).join(t("countdowns.comma")) + ".";
      }
      return (
        <p key={key} data-testid={`countdown-summary-${key}`}>
          <span className="font-medium">{t(`day_times.names.${key}`)}{item.today && ` (${clock(item.today)})`}</span><br />{text}
        </p>
      );
    });
  }

  function section(part: Part) {
    const v = valuesOf(kept!, changes, part);
    const problem = problemOf(part, v);
    const id = (key: string) => `countdown-${part}-${key}`;
    const flag = (key: Flag, label: string, help?: string) => <CheckField id={id(key)} checked={v[key]} onChange={(on) => edit(part, { [key]: on })} label={label} help={help} />;
    return (
      <fieldset key={part} disabled={saving} className="min-w-0 rounded-md border p-4 space-y-3" data-testid={`countdown-${part}`}>
        <legend className="px-1 text-lg font-medium">{t(`countdowns.${part}`)}</legend>
        {flag("on", t("countdowns.on"))}
        {part === "netz" ? flag("visible", t("countdowns.visible"), t("day_times.help.sunrise_visible")) : (
          <div role="group" aria-label={t("countdowns.opinions")}>
            <p className="text-sm font-medium">{t("countdowns.opinions")}</p>
            {flag("mga", t("countdowns.mga"))}
            {flag("gra", t("countdowns.gra"))}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          {MINUTES.map((key) => <MinutesField key={key} id={id(key)} label={t(`countdowns.${key}`)} value={v[key]} range={RANGES[key]} onChange={(text) => edit(part, { [key]: text })} />)}
        </div>
        {flag("full", t("countdowns.full"), t("countdowns.full_help"))}
        {problem && problem !== "bad_minutes" && <p className="text-sm text-destructive" role="alert" data-testid={id("problem")}>{t(`countdowns.${problem}`)}</p>}
        {!problem && (
          <div className="rounded-md bg-muted/60 p-3 text-sm space-y-2">
            {v.on ? <>{times.items.length > 0 && <p className="text-muted-foreground">{t("countdowns.today")}</p>}{summary(part, v)}</> : <p data-testid={id("off")}>{t("countdowns.off")}</p>}
          </div>
        )}
      </fieldset>
    );
  }

  const failure = siteError ?? times.error;
  return (
    <div className="p-4 md:p-8 space-y-6 max-w-3xl">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold" data-testid="countdowns-title">{t("countdowns.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("countdowns.intro")}</p>
        {site?.shabbat_mode === "static_frozen" && <p className="text-sm text-muted-foreground">{t("countdowns.shabbat")}</p>}
      </div>
      {failure && <LoadError message={failure} onRetry={() => { void reload(); times.retry(); }} />}
      {!kept && !failure && <p>{t("app.loading")}</p>}
      {kept && (
        <form onSubmit={handleSubmit} noValidate className="space-y-6" data-testid="countdowns-form">
          <ZoneNote zone={zone} />
          {section("netz")}
          {section("shma")}
          <div className="space-y-2">
            {error && <p className="text-sm text-destructive" role="alert" data-testid="countdowns-error">{error}</p>}
            {saved && <p className="text-sm text-green-700" role="status" data-testid="countdowns-saved">{t("common.saved")}</p>}
            {dirty && !saving && <p className="text-sm text-muted-foreground" role="status">{t("day_times.unsaved")}</p>}
            <div className="flex justify-end">
              <Button type="submit" disabled={saving || !dirty || !!blocked} data-testid="countdowns-save">{saving ? t("app.loading") : t("common.save")}</Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
