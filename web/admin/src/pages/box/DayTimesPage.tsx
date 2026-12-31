import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toZonedInput } from "@/lib/dates";
import { messageOf } from "@/lib/errors";
import { useBoardPlaces, useBoardZone, useFreshSite } from "@/lib/site";
import { LoadError } from "@/components/LoadError";
import { ZoneNote } from "@/components/ZoneNote";
import { Button } from "@/components/ui/button";
import { groupTimes, STRIP_MAX, stripCount, type DayTimeChoice } from "@/features/daytimes/groups";
import { useDayTimes } from "@/features/daytimes/useDayTimes";

export default function DayTimesPage() {
  const { t, i18n } = useTranslation();
  const { site, version, fresh, error: siteError, reload, save } = useFreshSite();
  const zone = useBoardZone();
  const places = useBoardPlaces("day_times");
  const { items, error: loadError, retry } = useDayTimes(fresh, version);
  // Seulement ce qu'on a changé ici : le reste suit le serveur, même modifié ailleurs entre-temps.
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const onBoard = (key: string) => site?.day_times?.includes(key) ?? false;
  const isOn = (i: DayTimeChoice) => changes[i.key] ?? onBoard(i.key);
  const dirty = items.some((i) => isOn(i) !== onBoard(i.key));
  const none = items.length > 0 && !items.some(isOn);
  const usual = items.every((i) => isOn(i) === i.by_default);
  const paged = site?.layout?.mode !== "full" && site?.layout?.bottom === "day_times" && stripCount(items, isOn) > STRIP_MAX;

  /** Un choix remis comme sur le serveur n'est plus un changement. */
  function choose(wanted: (i: DayTimeChoice) => boolean) {
    setChanges(Object.fromEntries(items.filter((i) => wanted(i) !== onBoard(i.key)).map((i) => [i.key, wanted(i)])));
    setSaved(false);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !dirty || none) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      // La liste part en entier : on relit d'abord, pour ne pas effacer un choix fait ailleurs.
      const now = (await reload(true))?.day_times;
      if (!now) return setError(t("layout.not_saved"));
      const wanted = items.filter((i) => changes[i.key] ?? now.includes(i.key)).map((i) => i.key);
      if (wanted.length === 0) return setError(t("day_times.need_one"));
      await save({ day_times: wanted });
      setChanges({});
      setSaved(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const failure = siteError ?? loadError;
  const boardLang = (["he", "fr", "en"] as const).find((l) => l === site?.primary_language) ?? "he";
  return (
    <div className="p-4 md:p-8 space-y-6 max-w-3xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold" data-testid="day-times-title">{t("day_times.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("day_times.intro")}</p>
      </div>
      {places && !places.rotation && !places.panel && (
        <p className="text-sm text-amber-700" role="status" data-testid="day-times-unseen">
          {t("day_times.unseen")} <Link to="/admin/layout" className="underline">{t("nav.layout")}</Link>
        </p>
      )}
      {failure && <LoadError message={failure} onRetry={() => { void reload(); retry(); }} />}
      {items.length === 0 && !failure && <p>{t("app.loading")}</p>}
      {items.length > 0 && (
        <form onSubmit={handleSubmit} className="space-y-6" data-testid="day-times-form">
          <ZoneNote zone={zone} />
          {groupTimes(items).map((group) => (
            <fieldset key={group.id} disabled={saving} className="space-y-2 min-w-0" data-testid={`day-times-${group.id}`}>
              <legend className="text-lg font-medium">{t(`day_times.groups.${group.id}`)}</legend>
              <ul className="rounded-md border divide-y">
                {group.items.map((i) => (
                  <li key={i.key}>
                    <label className="flex items-center gap-3 p-3 cursor-pointer" data-testid={`day-time-${i.key}`}>
                      <input type="checkbox" className="h-5 w-5 shrink-0" checked={isOn(i)} onChange={(e) => choose((x) => (x.key === i.key ? e.target.checked : isOn(x)))} />
                      <span className="flex-1 min-w-0 text-sm">
                        <span className="block text-base font-medium">{t(`day_times.names.${i.key}`, { defaultValue: i.labels[(i18n.resolvedLanguage ?? "fr") as "fr"] ?? i.labels.fr })}</span>
                        <span className="block text-muted-foreground">{t("day_times.on_board")} <bdi>{i.labels[boardLang]}</bdi></span>
                        {i18n.exists(`day_times.help.${i.key}`) && <span className="block text-muted-foreground">{t(`day_times.help.${i.key}`)}</span>}
                        {i.only_some_days && <span className="block text-muted-foreground">{t("day_times.some_days")}</span>}
                      </span>
                      <span className="shrink-0 tabular-nums" dir="ltr">
                        {i.today ? toZonedInput(i.today, zone).slice(11) : <><span aria-hidden>–</span><span className="sr-only">{t("day_times.not_today")}</span></>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
          {/* La page est longue : les boutons restent sous la main. */}
          <div className="sticky bottom-0 space-y-2 border-t bg-background py-3">
            {paged && <p className="text-sm text-amber-700" role="status" data-testid="day-times-paged">{t("day_times.paged", { max: STRIP_MAX })}</p>}
            {none && <p className="text-sm text-destructive" role="alert" data-testid="day-times-none">{t("day_times.need_one")}</p>}
            {error && <p className="text-sm text-destructive" role="alert" data-testid="day-times-error">{error}</p>}
            {saved && <p className="text-sm text-green-700" role="status" data-testid="day-times-saved">{t("common.saved")}</p>}
            {dirty && !saving && <p className="text-sm text-muted-foreground" role="status" data-testid="day-times-dirty">{t("day_times.unsaved")}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving || usual} onClick={() => choose((i) => i.by_default)} data-testid="day-times-usual">{t("day_times.usual")}</Button>
              <Button type="submit" disabled={saving || !dirty || none} data-testid="day-times-save">{saving ? t("app.loading") : t("common.save")}</Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
