/** Les contenus qui peuvent passer dans la rotation, dans l'ordre de départ. Les mêmes que Layout.kt. */
export const SCREEN_TYPES = [
  "occasion", "weekday", "shabbat", "day_times", "memorials", "holy_times",
  "announcements", "events", "halakha", "sponsors", "classes",
] as const;

export type ScreenType = (typeof SCREEN_TYPES)[number];
export type SideZone = "none" | "weekday" | "shabbat" | "day_times" | "memorials" | "announcements" | "classes";
export type BottomZone = "none" | "day_times" | "holy_times";

export interface LayoutScreen { type: ScreenType; on: boolean; seconds: number; full: boolean }

export interface LayoutConfig {
  /** Panneaux fixes et centre tournant, tout en grand tour à tour, ou panneaux avec certains écrans en grand. */
  mode: "panels" | "full" | "mixed";
  /** Les vrais côtés de l'écran, quel que soit le sens de lecture. */
  right: SideZone;
  left: SideZone;
  bottom: BottomZone;
  countdown: boolean;
  /** Le bandeau du prochain office. Absent d'une ancienne version : affiché. */
  next_service?: boolean;
  screens: LayoutScreen[];
}

/** Celle de Layout.kt ; sert avec un serveur qui n'envoie pas de mise en page. */
export const DEFAULT_LAYOUT: LayoutConfig = {
  mode: "panels", right: "weekday", left: "shabbat", bottom: "day_times", countdown: true, next_service: true,
  screens: SCREEN_TYPES.map((type) => ({ type, on: true, seconds: 12, full: type === "occasion" || type === "announcements" })),
};
