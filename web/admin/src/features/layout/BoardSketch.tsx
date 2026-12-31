import { cn } from "@/lib/utils";
import type { LayoutMode, Zone, Zones } from "@/lib/layoutDraft";

interface Props {
  mode: LayoutMode;
  zones: Zones;
  vertical: boolean;
  /** Le nom de chaque partie ; sans lui, le schéma est une simple vignette. */
  names?: Record<"clock" | "center" | Zone, string>;
}

/** Le tableau dessiné en blocs. Toujours de gauche à droite : ce sont les vrais côtés de l'écran. */
export function BoardSketch({ mode, zones, vertical, names }: Props) {
  const block = (part: "clock" | "center" | Zone, look: string) => (
    <span className={cn("flex items-center justify-center overflow-hidden rounded-sm text-center leading-tight min-w-0", names && "p-1 text-xs break-words", look)}
      data-testid={names && `sketch-${part}`}>
      {names && <span dir="auto" className="min-w-0">{names[part]}</span>}
    </span>
  );
  const panels = mode !== "full";
  const side = (zone: "left" | "right") => panels && zones[zone] !== "none" && block(zone, cn("bg-primary/20", vertical ? "flex-1" : "w-1/4 shrink-0"));
  const center = (
    <span className="relative flex flex-1 min-w-0 min-h-0">
      {block("center", "flex-1 border-2 border-dashed border-primary/60")}
    </span>
  );
  return (
    <span dir="ltr" aria-hidden={!names || undefined}
      className={cn("relative flex flex-col gap-1 rounded border bg-muted/60 p-1", vertical ? "aspect-[9/16]" : "aspect-video", names ? "w-full" : "h-20", names && (vertical ? "max-w-[220px]" : "max-w-[420px]"))}>
      {block("clock", cn("bg-foreground/20 shrink-0", names ? "min-h-7" : "h-2.5"))}
      {vertical ? (
        <>
          {panels && (zones.left !== "none" || zones.right !== "none") && <span className="flex gap-1 h-1/4 shrink-0">{side("left")}{side("right")}</span>}
          {center}
        </>
      ) : (
        <span className="flex flex-1 gap-1 min-h-0">{side("left")}{center}{side("right")}</span>
      )}
      {panels && zones.bottom !== "none" && block("bottom", cn("bg-primary/20 shrink-0", names ? "min-h-7" : "h-2.5"))}
      {/* Mixte : un écran en grand vient par moments par-dessus les panneaux. */}
      {mode === "mixed" && !names && <span className={cn("absolute rounded-sm border-2 border-primary bg-background/60", vertical ? "inset-x-1.5 bottom-2 top-5" : "inset-x-3 bottom-3 top-6")} />}
    </span>
  );
}
