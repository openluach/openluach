import type { components } from "@openluach/shared";

export type Layout = components["schemas"]["Layout"];
export type LayoutInput = components["schemas"]["LayoutInput"];
export type LayoutMode = Layout["mode"];
export type ScreenType = components["schemas"]["LayoutScreenType"];
export type Zone = "left" | "right" | "bottom";
export type Zones = Pick<Layout, Zone>;
export type ZoneContent = Zones[Zone];

export const MODES: LayoutMode[] = ["panels", "full", "mixed"];
export const ZONES: Zone[] = ["left", "right", "bottom"];
const SIDE: Layout["left"][] = ["none", "weekday", "shabbat", "day_times", "memorials", "announcements", "classes"];
/** Ce que chaque zone accepte ; les mêmes listes que Layout.kt. */
export const ZONE_CONTENTS: { left: Layout["left"][]; right: Layout["right"][]; bottom: Layout["bottom"][] } = {
  left: SIDE, right: SIDE, bottom: ["none", "day_times", "holy_times"],
};
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 120;

/** La durée reste du texte tant qu'on tape. */
export interface ScreenDraft { type: ScreenType; on: boolean; seconds: string; full: boolean }
export interface LayoutDraft extends Zones { mode: LayoutMode; countdown: boolean; next_service: boolean; screens: ScreenDraft[] }

export function toLayoutDraft(l: Layout): LayoutDraft {
  return {
    mode: l.mode, left: l.left, right: l.right, bottom: l.bottom, countdown: l.countdown, next_service: l.next_service,
    screens: l.screens.map(({ type, on, seconds, full }) => ({ type, on, seconds: String(seconds), full })),
  };
}

/** La zone, autre que [except], où se trouve ce contenu. */
export function zoneOf(zones: Zones, content: string, except?: Zone): Zone | undefined {
  return content === "none" ? undefined : ZONES.find((z) => z !== except && zones[z] === content);
}

/**
 * Pose [content] dans [zone]. S'il était déjà ailleurs, l'autre zone reçoit ce qui était ici,
 * ou se vide si elle ne l'accepte pas : jamais deux fois le même contenu.
 */
export function placeInZone(zones: Zones, zone: Zone, content: ZoneContent): Zones {
  const next: Record<Zone, ZoneContent> = { left: zones.left, right: zones.right, bottom: zones.bottom, [zone]: content };
  const other = zoneOf(zones, content, zone);
  if (other) {
    const accepted: ZoneContent[] = ZONE_CONTENTS[other];
    next[other] = accepted.includes(zones[zone]) ? zones[zone] : "none";
  }
  return next as Zones;
}

export function moveScreen(screens: ScreenDraft[], type: ScreenType, by: -1 | 1): ScreenDraft[] {
  const from = screens.findIndex((s) => s.type === type);
  const to = from + by;
  if (from < 0 || to < 0 || to >= screens.length) return screens;
  const next = [...screens];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type LayoutProblem = "need_one" | "bad_seconds";

export function validSeconds(text: string): boolean {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= MIN_SECONDS && n <= MAX_SECONDS;
}

export function layoutProblem(d: LayoutDraft): LayoutProblem | null {
  if (!d.screens.some((s) => s.on)) return "need_one";
  if (!d.screens.every((s) => validSeconds(s.seconds))) return "bad_seconds";
  return null;
}

/** La zone fixe qui retire cet écran de la rotation, s'il y en a une. */
export function fixedZone(d: LayoutDraft, s: ScreenDraft): Zone | undefined {
  if (d.mode === "full" || (d.mode === "mixed" && s.full)) return undefined;
  return zoneOf(d, s.type);
}

const toScreens = (d: LayoutDraft) => d.screens.map((s) => ({ ...s, seconds: Number(s.seconds) }));
const types = (d: LayoutDraft) => d.screens.map((s) => s.type);
const find = (d: LayoutDraft, type: ScreenType) => d.screens.find((s) => s.type === type)!;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Seulement ce qui a changé. Les zones partent ensemble, la liste des écrans en entier. */
export function layoutChanges(d: LayoutDraft, from: Layout): LayoutInput {
  const out: LayoutInput = {};
  if (d.mode !== from.mode) out.mode = d.mode;
  if (ZONES.some((z) => d[z] !== from[z])) Object.assign(out, { left: d.left, right: d.right, bottom: d.bottom });
  if (d.countdown !== from.countdown) out.countdown = d.countdown;
  if (d.next_service !== from.next_service) out.next_service = d.next_service;
  if (!same(toScreens(d), toScreens(toLayoutDraft(from)))) out.screens = toScreens(d);
  return out;
}

export const sameLayoutDraft = (a: LayoutDraft, b: LayoutDraft): boolean =>
  a.mode === b.mode && a.countdown === b.countdown && a.next_service === b.next_service && ZONES.every((z) => a[z] === b[z]) && same(toScreens(a), toScreens(b));

/**
 * Reprend les valeurs du serveur [next] dans la saisie [draft] partie de [base], sans toucher à ce
 * que l'utilisateur a changé : modèle, chaque zone, ordre des écrans, et chaque réglage d'écran.
 */
export function mergeLayoutDraft(draft: LayoutDraft, base: LayoutDraft, next: LayoutDraft): LayoutDraft {
  const pick = <T,>(d: T, b: T, n: T): T => (d === b ? n : d);
  // On pose les choix d'ici sur les zones du serveur : jamais de doublon, et les autres zones restent comme là-bas.
  let zones: Zones = { left: next.left, right: next.right, bottom: next.bottom };
  for (const z of ZONES) if (draft[z] !== base[z]) zones = placeInZone(zones, z, draft[z]);

  const order = same(types(draft), types(base)) ? types(next) : types(draft);
  return {
    mode: pick(draft.mode, base.mode, next.mode),
    ...zones,
    countdown: pick(draft.countdown, base.countdown, next.countdown),
    next_service: pick(draft.next_service, base.next_service, next.next_service),
    screens: order.map((type) => {
      const [d, b, n] = [find(draft, type), find(base, type), find(next, type)];
      return { type, on: pick(d.on, b.on, n.on), seconds: pick(d.seconds, b.seconds, n.seconds), full: pick(d.full, b.full, n.full) };
    }),
  };
}

/** Vrai si [merged] ne reprend pas un changement fait ailleurs, de [base] à [next]. */
export function overridesOthers(base: LayoutDraft, next: LayoutDraft, merged: LayoutDraft): boolean {
  const lost = (b: unknown, n: unknown, m: unknown) => !same(b, n) && !same(n, m);
  return (["mode", "countdown", "next_service", ...ZONES] as const).some((k) => lost(base[k], next[k], merged[k]))
    || lost(types(base), types(next), types(merged))
    || next.screens.some((n) => (["on", "seconds", "full"] as const).some((k) => lost(find(base, n.type)[k], n[k], find(merged, n.type)[k])));
}
