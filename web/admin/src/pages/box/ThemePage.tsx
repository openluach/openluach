import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";
import { useReload } from "@/lib/useReload";
import { useFreshSite } from "@/lib/site";
import { SWATCHES } from "@/lib/swatches";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/LoadError";
import { DisplayPreview } from "@/features/templates/DisplayPreview";

export default function ThemePage() {
  const { t } = useTranslation();
  const { site, fresh, save, error: siteError, reload } = useFreshSite();
  const [themes, setThemes] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadThemes() {
    try {
      const { data, error, response } = await api.GET("/api/admin/themes");
      if (error || !data) throw apiError(error, response);
      setThemes(data.items);
      setLoadError(null);
    } catch (e) {
      setLoadError(messageOf(e));
    }
  }
  useReload(loadThemes);

  async function choose(theme: string) {
    if (pending) return;
    setPending(theme);
    setError(null);
    try {
      await save({ theme });
    } catch (e) {
      setError(messageOf(e)); // le choix affiché revient tout seul à celui du serveur
    } finally {
      setPending(null);
    }
  }

  const active = pending ?? site?.theme;
  return (
    <div className="p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold" data-testid="theme-title">{t("theme.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("theme.intro")}</p>
      </div>
      {error && <p className="text-destructive" role="alert" data-testid="theme-error">{error}</p>}
      {(loadError ?? siteError) && <LoadError message={(loadError ?? siteError)!} onRetry={() => { void loadThemes(); void reload(); }} />}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 max-w-3xl" role="group" aria-label={t("theme.title")}>
        {themes.map((id) => (
          <button key={id} type="button" aria-pressed={active === id} disabled={!fresh || pending !== null}
            onClick={() => void choose(id)} data-testid={`theme-${id}`}
            className={cn("rounded-lg border p-3 text-start space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active === id && "ring-2 ring-primary")}>
            <span className="flex h-10 overflow-hidden rounded border" aria-hidden>
              {(SWATCHES[id] ?? []).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
            </span>
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              {t(`theme.names.${id}`, { defaultValue: id })}
              {active === id && <Check className="h-4 w-4 shrink-0" />}
            </span>
          </button>
        ))}
      </div>
      {site && <DisplayPreview orientation={site.vertical ? "vertical" : "horizontal"} />}
    </div>
  );
}
