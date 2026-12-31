import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { fixedZone, MAX_SECONDS, MIN_SECONDS, moveScreen, validSeconds, type LayoutDraft, type ScreenDraft, type ScreenType } from "@/lib/layoutDraft";

/** Les écrans qui tournent : ordre, affichage, durée, et « en grand » dans le modèle mixte. */
export function RotationList({ draft, onChange }: { draft: LayoutDraft; onChange: (change: (screens: ScreenDraft[]) => ScreenDraft[]) => void }) {
  const { t } = useTranslation();
  const list = useRef<HTMLOListElement>(null);
  const [moved, setMoved] = useState<{ type: ScreenType; by: -1 | 1 } | null>(null);
  const { screens } = draft;
  const last = screens.length - 1;

  // La ligne déplacée garde le focus, pour pouvoir appuyer plusieurs fois ; au bout, il passe à l'autre bouton.
  useLayoutEffect(() => {
    if (!moved) return;
    const button = (way: "up" | "down") => list.current?.querySelector<HTMLButtonElement>(`[data-testid="layout-${way}-${moved.type}"]`);
    const [wanted, other] = moved.by < 0 ? [button("up"), button("down")] : [button("down"), button("up")];
    (wanted?.disabled ? other : wanted)?.focus();
  }, [moved]);

  function move(type: ScreenType, by: -1 | 1) {
    onChange((s) => moveScreen(s, type, by));
    setMoved({ type, by });
  }
  const edit = (type: ScreenType, change: Partial<ScreenDraft>) =>
    onChange((s) => s.map((x) => (x.type === type ? { ...x, ...change } : x)));

  return (
    <>
      <ol ref={list} className="divide-y rounded-md border" data-testid="layout-screens">
        {screens.map((s, i) => {
          const name = t(`layout.types.${s.type}`);
          const zone = fixedZone(draft, s);
          return (
            <li key={s.type} className="p-3 space-y-2" data-testid={`layout-screen-${s.type}`}>
              <div className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums" aria-hidden>{i + 1}</span>
                <span className={cn("flex-1 min-w-0 font-medium", !s.on && "text-muted-foreground")}>{name}</span>
                <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={i === 0} aria-label={`${t("layout.up")} : ${name}`}
                  onClick={() => move(s.type, -1)} data-testid={`layout-up-${s.type}`}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={i === last} aria-label={`${t("layout.down")} : ${name}`}
                  onClick={() => move(s.type, 1)} data-testid={`layout-down-${s.type}`}><ArrowDown className="h-4 w-4" /></Button>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 ps-8 text-sm">
                <label className="flex items-center gap-2 min-h-10">
                  <input type="checkbox" role="switch" className="h-5 w-5" checked={s.on} aria-label={`${t("layout.on")} : ${name}`}
                    onChange={(e) => edit(s.type, { on: e.target.checked })} data-testid={`layout-on-${s.type}`} />
                  {t("layout.on")}
                </label>
                <label className="flex items-center gap-2">
                  <Input type="number" inputMode="numeric" className={cn("w-20", !validSeconds(s.seconds) && "border-destructive")} min={MIN_SECONDS} max={MAX_SECONDS} step={1} required
                    value={s.seconds} aria-label={`${t("layout.seconds")} : ${name}`} aria-invalid={!validSeconds(s.seconds) || undefined} aria-describedby={validSeconds(s.seconds) ? undefined : `layout-bad-${s.type}`}
                    onChange={(e) => edit(s.type, { seconds: e.target.value })} data-testid={`layout-seconds-${s.type}`} />
                  {t("layout.seconds")}
                </label>
                {draft.mode === "mixed" && (
                  <label className="flex items-center gap-2 min-h-10">
                    <input type="checkbox" className="h-5 w-5" checked={s.full} aria-label={`${t("layout.full")} : ${name}`}
                      onChange={(e) => edit(s.type, { full: e.target.checked })} data-testid={`layout-full-${s.type}`} />
                    {t("layout.full")}
                  </label>
                )}
              </div>
              {!validSeconds(s.seconds) && <p id={`layout-bad-${s.type}`} className="ps-8 text-sm text-destructive" data-testid={`layout-bad-${s.type}`}>{t("layout.bad_seconds", { min: MIN_SECONDS, max: MAX_SECONDS })}</p>}
              {s.on && zone && <p className="ps-8 text-sm text-muted-foreground" data-testid={`layout-fixed-${s.type}`}>{t("layout.in_zone", { zone: t(`layout.zones.${zone}`) })}</p>}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status" data-testid="layout-moved">
        {moved && t("layout.position", { name: t(`layout.types.${moved.type}`), n: screens.findIndex((s) => s.type === moved.type) + 1, total: screens.length })}
      </p>
    </>
  );
}
