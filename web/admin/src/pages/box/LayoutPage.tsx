import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { messageOf } from "@/lib/errors";
import {
  fixedZone, layoutChanges, layoutProblem, MAX_SECONDS, mergeLayoutDraft, MIN_SECONDS, MODES, overridesOthers, placeInZone, sameLayoutDraft, toLayoutDraft,
  zoneOf, ZONE_CONTENTS, ZONES, type Layout, type LayoutDraft, type Zone, type ZoneContent, type Zones,
} from "@/lib/layoutDraft";
import { useFreshSite, useSite } from "@/lib/site";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { BoardSketch } from "@/features/layout/BoardSketch";
import { RotationList } from "@/features/layout/RotationList";
import { DisplayPreview } from "@/features/templates/DisplayPreview";

export default function LayoutPage() {
  const { t } = useTranslation();
  const { site, fresh, error, reload } = useFreshSite();
  return (
    <div className="p-4 md:p-8 space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold" data-testid="layout-title">{t("layout.title")}</h1>
      {error && <LoadError message={error} onRetry={() => void reload()} />}
      {!fresh && !error && <p>{t("app.loading")}</p>}
      {fresh && site?.layout && <LayoutForm layout={site.layout} vertical={site.vertical ?? false} />}
    </div>
  );
}

type Notice = "common.saved" | "layout.saved_merged" | "layout.saved_replaced" | "site.changed_elsewhere";

interface Form {
  /** Les valeurs du serveur dont part la saisie. */
  base: LayoutDraft;
  draft: LayoutDraft;
  /**
   * La zone en cours de choix et les zones d'avant. Au clavier, une liste passe par chaque valeur :
   * on repart toujours d'ici, pour que les valeurs traversées ne dérangent pas les autres zones.
   * Une fois la liste quittée (`open` faux), il ne sert plus qu'à dire quel panneau a changé.
   */
  choosing: { zone: Zone; from: Zones; open: boolean } | null;
  /** Des changements faits ailleurs ont été écartés au profit de ceux d'ici : à dire en enregistrant. */
  replaced: boolean;
}

const formOf = (d: LayoutDraft): Form => ({ base: d, draft: d, choosing: null, replaced: false });

function LayoutForm({ layout, vertical }: { layout: Layout; vertical: boolean }) {
  const { t, i18n } = useTranslation();
  const { save, reload } = useSite();
  const [{ base, draft, choosing, replaced }, setForm] = useState(() => formOf(toLayoutDraft(layout)));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);

  const receive = (next: LayoutDraft) =>
    setForm((f) => {
      if (sameLayoutDraft(next, f.base)) return f;
      const merged = mergeLayoutDraft(f.draft, f.base, next);
      return { base: next, draft: merged, choosing: null, replaced: f.replaced || overridesOthers(f.base, next, merged) };
    });

  // Changé ailleurs : repris pendant le rendu, sauf ce qui est en cours de saisie ici (comme la page Réglages).
  // Pas pendant un enregistrement : sa réponse dira ce qui a été gardé.
  const [shown, setShown] = useState(layout);
  if (layout !== shown && !saving) {
    setShown(layout);
    receive(toLayoutDraft(layout));
  }

  function edit(change: (d: LayoutDraft) => Partial<LayoutDraft>) {
    setForm((f) => ({ ...f, draft: { ...f.draft, ...change(f.draft) }, choosing: null }));
    setNotice(null);
    setError(null);
  }

  function chooseZone(zone: Zone, content: ZoneContent) {
    setForm((f) => {
      const from = f.choosing?.open && f.choosing.zone === zone ? f.choosing.from : { left: f.draft.left, right: f.draft.right, bottom: f.draft.bottom };
      return { ...f, draft: { ...f.draft, ...placeInZone(from, zone, content) }, choosing: { zone, from, open: true } };
    });
    setNotice(null);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || layoutProblem(draft)) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      // La liste des écrans part en entier : on relit d'abord, pour ne pas effacer un changement fait ailleurs.
      const now = (await reload(true))?.layout;
      if (!now) return setError(t("layout.not_saved"));
      const current = toLayoutDraft(now);
      const elsewhere = !sameLayoutDraft(current, base);
      const sent = mergeLayoutDraft(draft, base, current);
      receive(current);
      if (layoutProblem(sent)) return setNotice("site.changed_elsewhere"); // le problème est affiché à côté
      const input = layoutChanges(sent, now);
      if (Object.keys(input).length === 0) return setNotice(elsewhere ? "site.changed_elsewhere" : "common.saved");
      const lost = replaced || overridesOthers(base, current, sent);
      const kept = toLayoutDraft((await save({ layout: input })).layout ?? now);
      setForm((f) => ({ base: kept, draft: mergeLayoutDraft(f.draft, sent, kept), choosing: null, replaced: false }));
      setNotice(lost ? "layout.saved_replaced" : elsewhere ? "layout.saved_merged" : "common.saved");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const content = (id: string) => t(id === "none" ? "layout.none" : `layout.types.${id}`);
  const displaced = choosing && zoneOf(choosing.from, draft[choosing.zone], choosing.zone);
  const problem = layoutProblem(draft);
  const active = draft.screens.filter((s) => s.on);
  const centerEmpty = active.length > 0 && active.every((s) => fixedZone(draft, s));

  function zoneSelect(zone: Zone) {
    return (
      <div className="space-y-1 min-w-0">
        <Label htmlFor={`layout-${zone}`}>{t(`layout.zones.${zone}`)}</Label>
        <NativeSelect id={`layout-${zone}`} value={draft[zone]} data-testid={`layout-${zone}`}
          onChange={(e) => chooseZone(zone, e.target.value as ZoneContent)}
          onBlur={() => setForm((f) => (f.choosing ? { ...f, choosing: { ...f.choosing, open: false } } : f))}>
          {ZONE_CONTENTS[zone].map((c) => <option key={c} value={c}>{content(c)}</option>)}
        </NativeSelect>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8" data-testid="layout-form">
      <fieldset className="space-y-3">
        <legend className="text-lg font-medium">{t("layout.modes_title")}</legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {MODES.map((mode) => (
            <label key={mode} className={cn("flex sm:flex-col items-center sm:items-start gap-3 rounded-lg border p-3 cursor-pointer focus-within:ring-2 focus-within:ring-ring", draft.mode === mode && "border-primary bg-accent/60")}>
              <BoardSketch mode={mode} zones={draft} vertical={vertical} />
              <span className="flex-1 min-w-0 space-y-1">
                <span className="flex items-center gap-2 font-medium">
                  <input type="radio" name="layout-mode" className="h-4 w-4 shrink-0" value={mode} checked={draft.mode === mode}
                    onChange={() => edit(() => ({ mode }))} data-testid={`layout-mode-${mode}`} />
                  {t(`layout.modes.${mode}`)}
                </span>
                <span className="block text-sm text-muted-foreground">{t(`layout.modes_help.${mode}`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("layout.zones_title")}</h2>
        {draft.mode === "full" ? <p className="text-sm text-muted-foreground" data-testid="layout-zones-unused">{t("layout.zones_unused")}</p> : (
          <>
            <p className="text-sm text-muted-foreground">{t(vertical ? "layout.zones_help_vertical" : "layout.zones_help")} {t("layout.zones_auto")}{draft.mode === "mixed" && ` ${t("layout.zones_auto_mixed")}`}</p>
            {/* La liste de gauche est à gauche, même quand la page se lit de droite à gauche. */}
            <div dir="ltr" className="grid grid-cols-2 gap-3">
              {ZONES.map((zone) => <div key={zone} dir={i18n.dir()} className={cn("min-w-0", zone === "bottom" && "col-span-2")}>{zoneSelect(zone)}</div>)}
            </div>
            <p className="text-sm" role="status" data-testid="layout-displaced">
              {displaced && t("layout.moved", { content: content(draft[choosing.zone]), zone: t(`layout.zones.${displaced}`), now: content(draft[displaced]) })}
            </p>
          </>
        )}
        <figure className="space-y-1">
          <figcaption className="text-sm font-medium">{t("layout.sketch")}</figcaption>
          <BoardSketch mode={draft.mode} zones={draft} vertical={vertical} names={{
            clock: t("layout.sketch_clock"), center: t("layout.sketch_center"), left: content(draft.left), right: content(draft.right), bottom: content(draft.bottom),
          }} />
        </figure>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("layout.screens_title")}</h2>
        <p className="text-sm text-muted-foreground">{t("layout.screens_help")} {t("layout.screens_priority")}</p>
        <RotationList draft={draft} onChange={(change) => edit((d) => ({ screens: change(d.screens) }))} />
        {centerEmpty && <p className="text-sm text-amber-700" role="status" data-testid="layout-center-empty">{t("layout.center_empty")}</p>}
        <label className="flex items-center gap-2 min-h-10 text-sm">
          <input type="checkbox" role="switch" className="h-5 w-5 shrink-0" checked={draft.countdown} onChange={(e) => edit(() => ({ countdown: e.target.checked }))} data-testid="layout-countdown" />
          {t("layout.countdown")}
        </label>
        <label className="flex items-center gap-2 min-h-10 text-sm">
          <input type="checkbox" role="switch" className="h-5 w-5 shrink-0" checked={draft.next_service} onChange={(e) => edit(() => ({ next_service: e.target.checked }))} data-testid="layout-next-service" />
          {t("layout.next_service")}
        </label>
      </section>

      <div className="space-y-2">
        {problem && <p className="text-sm text-destructive" role="alert" data-testid="layout-problem">{t(`layout.${problem}`, { min: MIN_SECONDS, max: MAX_SECONDS })}</p>}
        {error && <p className="text-sm text-destructive" role="alert" data-testid="layout-error">{error}</p>}
        {notice && <p className="text-sm text-green-700" role="status" data-testid="layout-saved">{t(notice)}{!sameLayoutDraft(draft, base) && ` ${t("common.unsaved_since")}`}</p>}
        <div className="flex justify-end">
          <Button type="submit" disabled={saving || problem !== null} data-testid="layout-save">{saving ? t("app.loading") : t("common.save")}</Button>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-medium">{t("layout.preview")}</h2>
        <p className="text-sm text-muted-foreground">{t("layout.preview_help")}</p>
        <DisplayPreview orientation={vertical ? "vertical" : "horizontal"} />
      </section>
    </form>
  );
}
