// web/display/src/core/types.ts
import type { LayoutConfig } from "./layout";

export interface DisplayConfig {
  theme?: string;
  name: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  timezone: string;
  primary_language: string;
  secondary_language: string | null;
  active_template_h: string;
  active_template_v: string;
  show_seconds: boolean;
  shabbat_mode: "board" | "static_frozen";
  candle_lighting_offset_min: number;
  havdalah_opinion: string;
  logo_url: string | null;
  /** Absente avec une ancienne box. */
  layout?: LayoutConfig;
}

export interface ThemePayload {
  mood: string;
  accent_color: string;
  background_data_url: string;
}

export interface Announcement {
  id: number;
  title: string;
  body_md: string;
  language: string;
  image_media_id?: number | null;
  start_at: string;
  end_at?: string | null;
  priority: "normal" | "important" | "urgent";
  weight: number;
  /** Durée à l'écran, en secondes ; sinon celle de l'écran Annonces. */
  seconds?: number | null;
  /** L'image seule, sans titre ni texte. */
  image_only?: boolean;
  /** Prend toute la place à son tour, même avec des panneaux fixes. */
  full?: boolean;
  /** Rien d'autre ne passe tant qu'elle est là. */
  exclusive?: boolean;
}

export interface DisplayEvent {
  id: number;
  title: string;
  description_md: string;
  at_civil_date?: string | null;
  at_hebrew_date?: string | null;
  /** Date déjà mise en forme (utile pour une date hébraïque) ; prioritaire si présente. */
  date_label?: string | null;
  at_time?: string | null;
  location_label: string;
  language: string;
}

export interface Sponsor {
  id: number;
  sponsor_label: string;
  dedication_md: string;
  image_media_id?: number;
  linked_memorial_person_id?: number;
}

export interface Halakha {
  id: number;
  text_md: string;
  language: string;
  source_label: string;
}

export interface Alert {
  id: number;
  message: string;
  language: string;
  style: "info" | "warning" | "critical";
  start_at: string;
  expires_at: string;
}

export interface Azkara {
  id: number;
  hebrew_name: string;
  transliterated_name: string;
  display_name: string;
  is_yahrzeit_today: boolean;
}

export interface Hiloula { name: string; hebrew_name: string }

export interface PrayerEntry {
  id: number;
  service: string;
  day_type: string;
  time_spec: { kind: "fixed"; time: string } | { kind: "relative"; anchor: string; offset_min: number };
  label_override?: string | null;
}

export interface ScreenConfig {
  id: number;
  type: string;
  is_active: boolean;
  sort_order: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  settings_json: any;
}

export interface Zmanim {
  date: string;
  alot_hashachar_72?: string | null;
  misheyakir?: string | null;
  sunrise?: string | null;
  sof_zman_shma_gra?: string | null;
  sof_zman_shma_mga?: string | null;
  sof_zman_tfila_gra?: string | null;
  sof_zman_tfila_mga?: string | null;
  chatzot?: string | null;
  mincha_gedola?: string | null;
  mincha_ketana?: string | null;
  plag_mincha?: string | null;
  sunset?: string | null;
  tset_3_stars?: string | null;
  tset_72?: string | null;
  candle_lighting?: string | null;
}

/** Un horaire choisi par la synagogue, avec son libellé. */
export interface DayTime { key: string; label: string; at: string | null }

/** Un compte à rebours : dans la rotation dès starts_at, seul à l'écran dès holds_at, fini à ends_at. */
export interface ZmanCountdown {
  key: string; title: string; opinion: string;
  at: string; starts_at: string; holds_at: string; ends_at: string;
  full: boolean;
}

/** Le compte du Omer ou les lumières de Hanouka : seul à l'écran jusqu'à holds_until, puis parmi les autres. */
export interface EveningScreenData {
  key: string; count: number; title: string; text: string; note: string; blessings: string[];
  starts_at: string; holds_until: string; ends_at: string;
  full: boolean;
}

export interface CalendarSnapshot {
  gregorian: string;
  hebrew: { year: number; month: string; day: number };
  parasha: string;
  daf: { tractate: string; page: number };
  omer: { in_omer: boolean; day: number };
  tags: string[];
  hiloulot: Hiloula[];
  // Textes déjà traduits, envoyés par l'app Android.
  hebrew_label?: string;
  gregorian_label?: string;
  daf_label?: string;
  yerushalmi_label?: string;
  omer_label?: string | null;
}

export interface HolyTime { kind: string; label: string; day_label: string; at: string }

/** Chabbat ou fête, en cours ou à venir. */
export interface HolyWindow {
  title: string; starts_at: string; ends_at: string; times: HolyTime[];
  occasion?: string; greeting?: string; end_label?: string;
}


/** Jour marqué mais non chômé : Hanouka, Pourim, Roch Hodech… */
export interface DayOccasion { id: string; title: string; greeting: string }

/** Sans heure : `times` est vide. `note` : lieu, nom du rav, durée. */
export interface ServiceLine { service: string; times: string[]; note?: string }
/** Un cours de la semaine : ses jours, et ses heures la prochaine fois. */
export interface ClassLine extends ServiceLine { day_label?: string; is_today?: boolean }
/** Les horaires d'une fête ou d'un jeûne qui approche. */
export interface HolidayPrayers { code: number; title: string; day_label: string; lines: ServiceLine[] }
/** Un office à venir ; [index] est son rang parmi les minyanim du même office. */
export interface NextService { list: "weekday" | "shabbat" | "holiday"; code?: number; service: string; index: number; time?: string; at: string }
export interface MemorialRow { name: string; parents?: string; male: boolean; hebrew_label: string; is_today: boolean }
export interface PrayerColumns { weekday: ServiceLine[]; shabbat: ServiceLine[]; holidays?: HolidayPrayers[] }

export interface DisplayData {
  now: string;
  calendar: CalendarSnapshot;
  zmanim: Zmanim;
  /** Absent avec une ancienne box. */
  day_times?: DayTime[];
  countdowns?: ZmanCountdown[];
  evenings?: EveningScreenData[];
  theme: ThemePayload;
  announcements: Announcement[];
  events: DisplayEvent[];
  sponsors: Sponsor[];
  halakha: Halakha[];
  alerts: Alert[];
  azkarot: Azkara[];
  hiloulot: Hiloula[];
  prayer_schedule: PrayerEntry[];
  screens: ScreenConfig[];
  holy_window?: HolyWindow | null;
  day_occasion?: DayOccasion | null;
  prayers?: PrayerColumns;
  classes?: ClassLine[];
  next_services?: NextService[];
  memorials?: MemorialRow[];
  shabbat_state: "normal" | "pre" | "active" | "motzaei";
}

export interface WSEvent {
  type: string;
  payload?: unknown;
}
