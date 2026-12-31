import type { ComponentProps, ReactElement } from "react";
import type { TFunction } from "i18next";
import type { ClassLine, DisplayConfig, DisplayData, DisplayEvent, MemorialRow, NextService } from "@/core/types";
import type { LayoutConfig, ScreenType } from "@/core/layout";
import { countdownPhase, eveningPhase } from "@/core/countdowns";
import { splitText } from "@/core/splitText";
import { dayTimes, evenPages } from "@/core/dayTimes";
import { MemorialWall } from "@/screens/MemorialWall";
import { HolyTimesScreen } from "@/screens/HolyTimesScreen";
import { OccasionCard } from "@/screens/OccasionCard";
import { NoticeCard } from "@/screens/NoticeCard";
import { PrayersColumn } from "@/screens/PrayersColumn";
import { ClassesList } from "@/screens/ClassesList";
import { ZmanCountdownScreen } from "@/screens/ZmanCountdownScreen";
import { EveningScreen } from "@/screens/EveningScreen";
import { DayTimesPanel } from "@/screens/DayTimesStrip";

export interface Slide { key: string; seconds: number; full: boolean; node: ReactElement }

export interface SlideContext { data: DisplayData; config: DisplayConfig; t: TFunction; language: string; vertical: boolean; next?: NextService; now: number }

/** « 2026-06-10 » est un jour, pas un instant : on le met en forme sans fuseau. */
function dayLabel(date: string, language: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime())) return date;
  return day.toLocaleDateString(language, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

function eventDetail(event: DisplayEvent, language: string): string {
  const date = event.date_label || (event.at_civil_date ? dayLabel(event.at_civil_date, language) : "");
  return [date, event.at_time, event.location_label].filter(Boolean).join(" · ");
}

/** Cinq noms par page à côté des panneaux (quatre sous le bandeau du prochain office), neuf en plein écran : lisibles du fond de la salle. */
export function memorialPages(items: MemorialRow[], size: number): MemorialRow[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
}

/** Pour ne laisser aucun trou dans la grille d'un écran large. */
const WIDE_COLUMNS = [1, 1, 2, 3, 2, 2, 3, 3, 4, 3];

type Notice = Omit<ComponentProps<typeof NoticeCard>, "large" | "page">;

/** Une fiche, ou plusieurs si le texte est trop long pour rester lisible sur une seule. */
function notices(key: string, notice: Notice, full: boolean, context: Pick<SlideContext, "next">) {
  if (notice.image && notice.imageOnly) return [{ key: `${key}-0`, node: <NoticeCard {...notice} large={full} /> }];
  const room = (notice.image ? 0.45 : 1) * (full ? 1100 : context.next ? 420 : 560) - (notice.title ? (full ? 200 : 120) : 0);
  const parts = splitText(notice.body ?? "", room);
  return parts.map((body, i) => ({
    key: `${key}-${i}`,
    node: <NoticeCard {...notice} body={body} large={full} page={parts.length > 1 ? `${i + 1}/${parts.length}` : undefined} />,
  }));
}

const concat = <T,>(lists: T[][]) => lists.reduce<T[]>((all, list) => all.concat(list), []);

export function announcementCards(context: Pick<SlideContext, "data" | "t" | "next">, full: boolean) {
  const { data, t } = context;
  return concat((data.announcements ?? []).map((a) => notices(`announcement-${a.id}`, {
    kind: t("screens.announcements_title"), title: a.title, body: a.body_md,
    badge: a.priority === "normal" ? undefined : t(`screens.priority.${a.priority}`),
    image: a.image_media_id ? `/api/media/${a.image_media_id}` : undefined, imageOnly: a.image_only,
  }, full || !!a.full || !!a.exclusive, context).map((page) => ({ ...page, seconds: a.seconds ?? undefined, full: full || !!a.full || !!a.exclusive }))));
}

/** Les cours, quelques-uns par page. */
export function classPages(items: ClassLine[], size: number, wide = false): { key: string; node: ReactElement }[] {
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, i) => ({
    key: `classes-${i}`,
    node: <ClassesList items={items.slice(i * size, i * size + size)} page={count > 1 ? `${i + 1}/${count}` : undefined} wide={wide} />,
  }));
}

/** Les horaires du jour, en autant de pages qu'il faut pour rester lisibles. */
export function dayTimePages({ data, config, t }: Pick<SlideContext, "data" | "config" | "t">, max: number): { key: string; node: ReactElement }[] {
  return evenPages(dayTimes(data, t), max).map((times, i, all) => ({
    key: i ? `day_times-${i}` : "day_times",
    node: <DayTimesPanel times={times} tz={config.timezone} page={all.length > 1 ? `${i + 1}/${all.length}` : undefined} />,
  }));
}

/** Les panneaux d'offices d'une zone. Les fêtes qui approchent passent avec Chabbat, dans l'ordre. */
export function prayerPanels(zone: "weekday" | "shabbat", context: SlideContext, large?: "wide" | "tall"): { key: string; node: ReactElement }[] {
  const { data, t, next } = context;
  const lines = data.prayers?.[zone] ?? [];
  const usual = lines.length
    ? [{ key: zone, node: <PrayersColumn title={t(`shul.${zone}`)} lines={lines} next={next?.list === zone ? next : undefined} large={large} /> }]
    : [];
  if (zone === "weekday") return usual;
  return (data.prayers?.holidays ?? []).map((holiday) => ({
    key: `holiday-${holiday.code}`,
    node: <PrayersColumn title={holiday.title} lines={holiday.lines} next={next?.code === holiday.code ? next : undefined} large={large} />,
  })).concat(usual);
}

/** Les pages d'un écran ; aucune s'il n'a rien à montrer. */
function pages(type: ScreenType, full: boolean, context: SlideContext): { key: string; node: ReactElement; seconds?: number; full?: boolean }[] {
  const { data, config, t, language, vertical } = context;
  const one = (node: ReactElement) => [{ key: type, node }];
  switch (type) {
    case "occasion":
      return data.day_occasion ? one(<OccasionCard occasion={data.day_occasion} />) : [];
    case "weekday":
    case "shabbat":
      return prayerPanels(type, context, full ? (vertical ? "tall" : "wide") : undefined);
    case "day_times":
      return dayTimePages(context, full ? 16 : 12);
    case "memorials":
      return memorialPages(data.memorials ?? [], full ? 9 : context.next ? 4 : 5).map((page, i) => ({
        key: `memorials-${i}`,
        node: <MemorialWall items={page} columns={full && !vertical ? WIDE_COLUMNS[page.length] : 2} />,
      }));
    case "holy_times":
      return data.holy_window ? one(<HolyTimesScreen window={data.holy_window} tz={config.timezone} />) : [];
    case "announcements":
      return announcementCards(context, full);
    case "classes":
      return classPages(data.classes ?? [], full ? (vertical ? 7 : context.next ? 4 : 5) : context.next ? 3 : 4, full && !vertical);
    case "events":
      return concat((data.events ?? []).map((e) => notices(`event-${e.id}`,
        { kind: t("screens.events_title"), title: e.title, detail: eventDetail(e, language), body: e.description_md }, full, context)));
    case "halakha":
      return concat((data.halakha ?? []).map((h) => notices(`halakha-${h.id}`,
        { kind: t("screens.halakha_title"), body: h.text_md, footer: h.source_label }, full, context)));
    case "sponsors":
      return concat((data.sponsors ?? []).map((x) => notices(`sponsor-${x.id}`,
        { kind: t("screens.sponsors_title"), title: x.sponsor_label, body: x.dedication_md }, full, context)));
    default:
      // Un écran que cette version ne connaît pas encore.
      return [];
  }
}

/** Un passage du compte à rebours dans la rotation, comme sur l'ancien tableau. */
const COUNTDOWN_SECONDS = 15;

/** La rotation : les écrans actifs, dans l'ordre choisi, sans ceux déjà visibles dans une zone fixe. */
export function buildSlides(layout: LayoutConfig, fixed: string[], context: SlideContext): Slide[] {
  const { data, now, config } = context;
  const countdown = (phase: "rotate" | "hold") => (data.countdowns ?? []).filter((c) => countdownPhase(c, now) === phase).map((c) => ({
    key: `countdown-${c.key}`, seconds: COUNTDOWN_SECONDS, full: c.full || layout.mode === "full",
    node: <ZmanCountdownScreen item={c} tz={config.timezone} />,
  })).concat((data.evenings ?? []).filter((e) => eveningPhase(e, now) === phase).map((e) => ({
    key: `evening-${e.key}`, seconds: COUNTDOWN_SECONDS, full: e.full || layout.mode === "full", node: <EveningScreen item={e} />,
  })));
  // L'heure n'attend pas : elle passe même avant un message affiché seul.
  const held = countdown("hold");
  if (held.length) return held;
  const alone = (data.announcements ?? []).filter((a) => a.exclusive);
  if (alone.length) {
    const seconds = layout.screens.filter((s) => s.type === "announcements")[0]?.seconds ?? 12;
    return announcementCards({ ...context, data: { ...data, announcements: alone } }, true).map((page) => ({ ...page, seconds: page.seconds ?? seconds }));
  }
  return layout.screens.reduce<Slide[]>((slides, screen) => {
    const full = layout.mode === "full" || (layout.mode === "mixed" && screen.full);
    if (!screen.on) return slides;
    const zoned = !full && fixed.indexOf(screen.type) >= 0;
    return slides.concat(pages(screen.type, full, context)
      // Déjà dans un panneau : seules passent en plus les annonces prévues en grand.
      .filter((page) => !zoned || page.full)
      .map((page) => ({ key: page.key, node: page.node, seconds: page.seconds ?? screen.seconds, full: page.full ?? full })));
  }, countdown("rotate"));
}
