import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { toZonedInput } from "@/lib/dates";
import { messageOf } from "@/lib/errors";
import { useBoardZone, useFreshSite } from "@/lib/site";
import { LoadError } from "@/components/LoadError";
import { CheckField, MinutesField } from "@/components/SettingFields";
import { ZoneNote } from "@/components/ZoneNote";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { FRIDAY_MIN, MINUTES, NO_CHANGES, PARTS, RANGES, toInput, validValues, valuesOf, type Changes, type Part, type Values } from "@/features/evenings/draft";

/** Ce que le tableau montrera ce soir ; la box n'en dit rien hors du Omer et de Hanouka. */
interface Tonight { key: string; count: number; starts_at: string; ends_at: string }

export default function EveningsPage() {
  const { t } = useTranslation();
  const { site, version, fresh, error: siteError, reload, save } = useFreshSite();
  const zone = useBoardZone();
  const [tonight, setTonight] = useState<Tonight[]>([]);
  // Seulement ce qu'on a changé ici : le reste suit la box, même modifié ailleurs entre-temps.
  const [changes, setChanges] = useState<Changes>(NO_CHANGES);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!fresh) return;
    let current = true;
    api.GET("/api/display/data").then(
      ({ data }) => { if (current) setTonight((data as { evenings?: Tonight[] } | undefined)?.evenings ?? []); },
      () => { if (current) setTonight([]); }, // un simple complément : la page marche sans
    );
    return () => { current = false; };
  }, [fresh, version]);

  const kept = fresh ? site?.evenings : undefined;
  const input = kept ? toInput(kept, changes) : {};
  const dirty = Object.keys(input).length > 0;
  const blocked = !!kept && !PARTS.every((part) => validValues(valuesOf(kept, changes, part)));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !dirty || blocked) return;
    setSaving(true);
    setError(null);
    try {
      await save({ evenings: input });
      setChanges(NO_CHANGES);
      setSaved(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const clock = (iso: string) => toZonedInput(iso, zone).slice(11);
  const alone = (v: Values) => (Number(v.hold_min) === 0 ? t("evenings.never_alone") : t(v.full ? "evenings.alone_full" : "evenings.alone_center", { min: Number(v.hold_min) }));
  const starts = (from: Values["from"], v: Values) => t(`evenings.starts_${from}${Number(v.offset_min) > 0 ? "_later" : ""}`, { min: Number(v.offset_min) });

  /** Ce que verra la synagogue avec ces réglages, sans heure : elles changent d'un soir à l'autre. */
  function summary(part: Part, v: Values) {
    const event = tonight.find((e) => e.key === part);
    return (
      <>
        <p data-testid={`evening-summary-${part}`}>{starts(part === "omer" ? "nightfall" : v.from, v)}{alone(v)}</p>
        {part === "chanukah" && (
          <>
            <p data-testid="evening-friday">{t("evenings.friday", { min: Math.max(FRIDAY_MIN, Number(v.hold_min)) })}</p>
            {v.from === "sunset" && <p data-testid="evening-saturday">{t("evenings.saturday")}</p>}
          </>
        )}
        {event && !(input as Record<string, unknown>)[part] && (
          <p className="font-medium" data-testid={`evening-tonight-${part}`}>{t(`evenings.tonight_${part}`, { n: event.count, from: clock(event.starts_at), to: clock(event.ends_at) })}</p>
        )}
      </>
    );
  }

  function section(part: Part) {
    const v = valuesOf(kept!, changes, part);
    const id = (key: string) => `evening-${part}-${key}`;
    const edit = (change: Partial<Values>) => {
      setChanges((c) => ({ ...c, [part]: { ...c[part], ...change } }));
      setSaved(false);
      setError(null);
    };
    const check = (key: "on" | "full" | "blessing", label: string, help?: string) => <CheckField id={id(key)} checked={v[key]} onChange={(on) => edit({ [key]: on })} label={label} help={help} />;
    const pick = (key: string, label: string, value: string, options: [string, string][], onChange: (value: string) => void) => (
      <div className="space-y-1">
        <Label htmlFor={id(key)}>{label}</Label>
        <NativeSelect id={id(key)} value={value} onChange={(e) => onChange(e.target.value)} data-testid={id(key)}>
          {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
        </NativeSelect>
      </div>
    );
    return (
      <fieldset key={part} disabled={saving} className="min-w-0 rounded-md border p-4 space-y-3" data-testid={`evening-${part}`}>
        <legend className="px-1 text-lg font-medium">{t(`evenings.${part}`)}</legend>
        {check("on", t("evenings.on"))}
        {part === "omer"
          ? <p className="text-sm text-muted-foreground">{t("evenings.omer_hour")}</p>
          : pick("from", t("evenings.from"), v.from, [["sunset", t("evenings.sunset")], ["nightfall", t("evenings.nightfall")]], (from) => edit({ from: from as Values["from"] }))}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          {MINUTES.map((key) => <MinutesField key={key} id={id(key)} label={t(`evenings.${key}`)} value={v[key]} range={RANGES[key]} onChange={(text) => edit({ [key]: text })} />)}
        </div>
        {check("full", t("countdowns.full"), t("countdowns.full_help"))}
        {check("blessing", t(`evenings.blessing_${part}`))}
        {part === "omer"
          ? pick("baomer", t("evenings.nusach"), v.baomer ? "yes" : "no", [["no", "היום יום אחד לעומר"], ["yes", "היום יום אחד בעומר"]], (value) => edit({ baomer: value === "yes" }))
          : v.blessing && pick("shel", t("evenings.nusach"), v.shel ? "yes" : "no", [["no", "להדליק נר חנוכה"], ["yes", "להדליק נר של חנוכה"]], (value) => edit({ shel: value === "yes" }))}
        {validValues(v) && (
          <div className="rounded-md bg-muted/60 p-3 text-sm space-y-2">
            {v.on ? summary(part, v) : <p data-testid={id("off")}>{t("evenings.off")}</p>}
          </div>
        )}
      </fieldset>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-3xl">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold" data-testid="evenings-title">{t("evenings.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("evenings.intro")}</p>
        <p className="text-sm text-amber-700">{t("evenings.rabbi")}</p>
        {site?.shabbat_mode === "static_frozen" && <p className="text-sm text-muted-foreground" data-testid="evenings-frozen">{t("evenings.shabbat")}</p>}
      </div>
      {siteError && <LoadError message={siteError} onRetry={() => void reload()} />}
      {!kept && !siteError && <p>{t("app.loading")}</p>}
      {kept && (
        <form onSubmit={handleSubmit} noValidate className="space-y-6" data-testid="evenings-form">
          {tonight.length > 0 && <ZoneNote zone={zone} />}
          {PARTS.map(section)}
          <div className="space-y-2">
            {error && <p className="text-sm text-destructive" role="alert" data-testid="evenings-error">{error}</p>}
            {saved && <p className="text-sm text-green-700" role="status" data-testid="evenings-saved">{t("common.saved")}</p>}
            {dirty && !saving && <p className="text-sm text-muted-foreground" role="status">{t("day_times.unsaved")}</p>}
            <div className="flex justify-end">
              <Button type="submit" disabled={saving || !dirty || blocked} data-testid="evenings-save">{saving ? t("app.loading") : t("common.save")}</Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
