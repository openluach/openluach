import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { components } from "@openluach/shared";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";
import { HAVDALAH } from "@/lib/havdalah";
import { CUSTOM_CITY, mergeSiteDraft, sameSiteDraft, siteChanges, toSiteDraft, type SiteDraft } from "@/lib/siteDraft";
import { SWATCHES } from "@/lib/swatches";
import { useReload } from "@/lib/useReload";
import { useFreshSite, useSite, type SiteConfig } from "@/lib/site";
import { ImageField } from "@/components/ImageField";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";

type City = components["schemas"]["City"];

function timeZones(current: string): string[] {
  const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["Asia/Jerusalem", "Europe/Paris", "America/New_York", "UTC"];
  return known.includes(current) ? known : [current, ...known];
}

export default function BoxSitePage() {
  const { t } = useTranslation();
  const { site, fresh, error, reload } = useFreshSite();
  return (
    <div className="p-4 md:p-8 space-y-6 max-w-2xl">
      <h1 className="text-2xl font-semibold" data-testid="site-title">{t("nav.settings")}</h1>
      {error && <LoadError message={error} onRetry={() => void reload()} />}
      {!fresh && !error && <p>{t("app.loading")}</p>}
      {fresh && site && <SiteForm site={site} />}
    </div>
  );
}

function SiteForm({ site }: { site: SiteConfig }) {
  const { t, i18n } = useTranslation();
  const { save, reload } = useSite();
  // `base` : les valeurs du serveur dont part la saisie.
  const [{ base, draft }, setForm] = useState(() => ({ base: toSiteDraft(site), draft: toSiteDraft(site) }));
  const setDraft = (change: (d: SiteDraft) => SiteDraft) => setForm((f) => ({ ...f, draft: change(f.draft) }));
  const [cities, setCities] = useState<City[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [citiesError, setCitiesError] = useState<string | null>(null);
  const [notice, setNotice] = useState<"common.saved" | "site.changed_elsewhere" | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  async function loadCities() {
    try {
      const { data, error, response } = await api.GET("/api/admin/cities");
      if (error || !data) throw apiError(error, response);
      setCities(data.items);
      setCitiesError(null);
    } catch (e) {
      setCitiesError(messageOf(e));
    }
  }
  useReload(loadCities);

  // Réglages changés ailleurs : on les reprend, sauf ce qui est en cours de saisie ici.
  // Fait pendant le rendu, pas après : un message ne doit jamais s'afficher à côté des anciennes valeurs.
  const [shown, setShown] = useState(site);
  if (site !== shown) {
    setShown(site);
    const next = toSiteDraft(site);
    setForm((f) => ({ base: next, draft: mergeSiteDraft(f.draft, f.base, next) }));
  }

  function set<K extends keyof SiteDraft>(key: K, value: SiteDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setNotice(null);
  }

  function chooseCity(id: string) {
    const city = cities.find((c) => c.id === id);
    setNotice(null);
    // « Autre lieu » part de la position actuelle, à corriger.
    setDraft((d) => city ? {
      ...d, city_id: id, latitude: String(city.latitude), longitude: String(city.longitude), elevation_m: String(city.elevation_m),
      timezone: city.timezone, israel: city.israel, candles: String(city.candle_lighting_offset_min),
    } : { ...d, city_id: id });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sending) return; // enregistrer maintenant oublierait le logo
    setError(null);
    const input = siteChanges(draft, site);
    setSaving(true);
    try {
      if (Object.keys(input).length === 0) {
        const now = await reload(true);
        if (now) setNotice(sameSiteDraft(toSiteDraft(now), base) ? "common.saved" : "site.changed_elsewhere");
        return;
      }
      const sent = draft;
      const kept = toSiteDraft(await save(input));
      setForm((f) => ({ base: kept, draft: mergeSiteDraft(f.draft, sent, kept) }));
      setNotice("common.saved");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const lang = (["fr", "he", "en"] as const).find((l) => l === i18n.resolvedLanguage) ?? "fr";
  const sorted = [...cities].sort((a, b) => a.names[lang].localeCompare(b.names[lang], lang));
  const custom = draft.city_id === CUSTOM_CITY;

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="site-form">
      <div className="space-y-1">
        <Label htmlFor="site-name">{t("site.fields.name")}</Label>
        <Input id="site-name" dir="auto" maxLength={200} value={draft.name} onChange={(e) => set("name", e.target.value)} data-testid="site-name" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="site-city">{t("site.fields.city")}</Label>
        <NativeSelect id="site-city" value={draft.city_id} onChange={(e) => chooseCity(e.target.value)} data-testid="site-city">
          {!custom && !cities.some((c) => c.id === draft.city_id) && <option value={draft.city_id}>{draft.city_id}</option>}
          {sorted.map((c) => <option key={c.id} value={c.id}>{c.names[lang]}</option>)}
          <option value={CUSTOM_CITY}>{t("site.other_place")}</option>
        </NativeSelect>
      </div>
      {custom && (
        <fieldset className="border rounded-md p-3 space-y-3" data-testid="site-custom">
          <legend className="text-sm font-medium px-1">{t("site.other_place")}</legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="site-lat">{t("site.fields.latitude")}</Label>
              <Input id="site-lat" type="number" step="any" min={-90} max={90} required value={draft.latitude} onChange={(e) => set("latitude", e.target.value)} data-testid="site-lat" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="site-lng">{t("site.fields.longitude")}</Label>
              <Input id="site-lng" type="number" step="any" min={-180} max={180} required value={draft.longitude} onChange={(e) => set("longitude", e.target.value)} data-testid="site-lng" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="site-elev">{t("site.fields.elevation_m")}</Label>
              <Input id="site-elev" type="number" step="any" min={-1000} max={9000} required value={draft.elevation_m} onChange={(e) => set("elevation_m", e.target.value)} data-testid="site-elev" />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="site-tz">{t("site.fields.timezone")}</Label>
            <NativeSelect id="site-tz" value={draft.timezone} onChange={(e) => set("timezone", e.target.value)} data-testid="site-tz">
              {timeZones(draft.timezone).map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </NativeSelect>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.israel} onChange={(e) => set("israel", e.target.checked)} data-testid="site-israel" />
            {t("site.fields.israel")}
          </label>
        </fieldset>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="site-candle">{t("site.fields.candle_lighting_offset_min")}</Label>
          <Input id="site-candle" type="number" min={0} max={120} required value={draft.candles} onChange={(e) => set("candles", e.target.value)} data-testid="site-candle" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="site-havdalah">{t("site.fields.havdalah_opinion")}</Label>
          <NativeSelect id="site-havdalah" value={draft.havdalah_opinion} onChange={(e) => set("havdalah_opinion", e.target.value)} data-testid="site-havdalah">
            {HAVDALAH.map(([code, key]) => <option key={code} value={code}>{t(key)}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="site-lang">{t("site.fields.board_language")}</Label>
          <NativeSelect id="site-lang" value={draft.primary_language} onChange={(e) => set("primary_language", e.target.value)} data-testid="site-lang">
            <option value="he">עברית</option>
            <option value="fr">Français</option>
            <option value="en">English</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="site-orientation">{t("site.fields.orientation")}</Label>
          <NativeSelect id="site-orientation" value={draft.vertical ? "v" : "h"} onChange={(e) => set("vertical", e.target.value === "v")} data-testid="site-orientation">
            <option value="h">{t("site.orientation.horizontal")}</option>
            <option value="v">{t("site.orientation.vertical")}</option>
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="site-shabbat">{t("site.fields.shabbat_mode")}</Label>
        <NativeSelect id="site-shabbat" value={draft.shabbat_mode} onChange={(e) => set("shabbat_mode", e.target.value as SiteDraft["shabbat_mode"])} data-testid="site-shabbat">
          <option value="board">{t("site.shabbat.board")}</option>
          <option value="static_frozen">{t("site.shabbat.fixed")}</option>
        </NativeSelect>
        <p className="text-sm text-muted-foreground">{t(draft.shabbat_mode === "board" ? "site.shabbat.board_help" : "site.shabbat.fixed_help")}</p>
      </div>
      <div className="space-y-1">
        <ImageField value={draft.logo} onChange={(id) => set("logo", id)} onBusy={setSending} testId="site-logo"
          logo={{ label: t("site.fields.logo"), background: SWATCHES[site.theme ?? ""]?.[0] }} />
        <p className="text-sm text-muted-foreground">{t("site.logo_help")}</p>
      </div>
      {citiesError && <LoadError message={citiesError} onRetry={() => void loadCities()} />}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {notice && <p className="text-sm text-green-700" role="status" data-testid="site-saved">{t(notice)}{Object.keys(siteChanges(draft, site)).length > 0 && ` ${t("common.unsaved_since")}`}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={saving || sending} data-testid="site-save">{saving ? t("app.loading") : t("common.save")}</Button>
      </div>
    </form>
  );
}
