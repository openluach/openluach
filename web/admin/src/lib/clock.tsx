import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { components } from "@openluach/shared";
import { useLocation } from "react-router-dom";
import { api } from "@/lib/api";
import { ApiError, apiError, messageOf } from "@/lib/errors";
import { useReload } from "@/lib/useReload";

export type BoxClock = components["schemas"]["BoxClock"];

const MAX_ROUND_TRIP_MS = 5_000;
/** À partir de là, on prévient. */
const NOTICEABLE_MS = 60_000;

interface Measure {
  clock: BoxClock;
  /** Heure du tableau moins heure du téléphone, en ms. Null si la réponse a trop tardé pour le dire. */
  gap: number | null;
  /** Ce qui sépare, à ce moment, l'horloge du téléphone d'un compteur qui ne saute jamais. */
  drift: number;
}

const drift = () => Date.now() - performance.now();
const jumped = (m: Measure) => Math.abs(drift() - m.drift) >= 1_000;

interface ClockValue extends Measure {
  /** La box accepte l'heure du téléphone. Sinon, elle a celle d'Internet : c'est lui qu'il faut soupçonner. */
  phoneAllowed: boolean;
  noticeable: boolean;
  setting: boolean;
  done: boolean;
  error: string | null;
  setFromPhone: () => Promise<void>;
}

const ClockContext = createContext<ClockValue | null>(null);

/** Demande l'heure à la box et la compare à celle du téléphone au milieu de l'aller-retour. */
async function timed(ask: () => Promise<{ data?: BoxClock; error?: unknown; response: Response }>): Promise<Measure> {
  const start = Date.now();
  const ticks = performance.now();
  const { data, error, response } = await ask();
  if (error || !data) throw apiError(error, response);
  const trip = performance.now() - ticks;
  // Téléphone endormi ou remis à l'heure pendant la demande : la mesure ne vaut rien non plus.
  const steady = Math.abs(Date.now() - start - trip) < 1_000;
  const gap = trip <= MAX_ROUND_TRIP_MS && steady ? Date.parse(data.now) - (start + trip / 2) : null;
  return { clock: data, gap, drift: drift() };
}

/** L'heure de la box, comparée à celle du téléphone à l'ouverture et au retour sur la page. */
export function ClockProvider({ children }: { children: ReactNode }) {
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [refused, setRefused] = useState(false);
  const [setting, setSetting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);
  const applied = useRef(0);

  // Une réponse à une demande plus ancienne que celle déjà montrée ne compte plus.
  const receive = useCallback((turn: number, next: Measure) => {
    if (turn <= applied.current) return;
    applied.current = turn;
    setMeasure(next);
  }, []);

  const check = useCallback(async () => {
    const ask = () => timed(() => api.GET("/api/admin/clock"));
    let turn = ++asked.current;
    try {
      let next = await ask();
      if (next.gap === null) {
        turn = ++asked.current;
        next = await ask();
      }
      receive(turn, next);
    } catch { /* l'administration marche sans cette comparaison ; nouvel essai au retour sur la page */ }
  }, [receive]);

  const restart = useCallback(() => {
    setDone(false);
    setRefused(false);
    setError(null);
    void check();
  }, [check]);

  useReload(restart);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") restart(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [restart]);

  // Le téléphone a été remis à l'heure page ouverte : l'écart mesuré ne vaut plus rien, on recommence.
  useEffect(() => {
    if (!measure || measure.gap === null) return;
    const timer = setInterval(() => {
      if (!jumped(measure)) return;
      setMeasure({ ...measure, gap: null });
      restart();
    }, 1_000);
    return () => clearInterval(timer);
  }, [measure, restart]);

  const { pathname } = useLocation();
  useEffect(() => setDone(false), [pathname]);

  const setFromPhone = useCallback(async () => {
    setSetting(true);
    setError(null);
    try {
      const next = await timed(() => api.POST("/api/admin/clock", { body: { now: new Date(Date.now()).toISOString() } }));
      receive(++asked.current, next); // les lectures parties avant ne comptent plus
      setDone(true);
      if (next.gap === null) void check();
    } catch (e) {
      if (e instanceof ApiError && e.code === "internet_time") setRefused(true);
      else setError(messageOf(e));
      void check(); // la box a pu se mettre à l'heure sans que la réponse arrive
    } finally {
      setSetting(false);
    }
  }, [check, receive]);

  const value = useMemo(() => measure && {
    ...measure, setting, done, error, setFromPhone,
    phoneAllowed: measure.clock.phone_allowed && !refused,
    noticeable: measure.gap !== null && Math.abs(measure.gap) >= NOTICEABLE_MS,
  }, [measure, refused, setting, done, error, setFromPhone]);
  return <ClockContext.Provider value={value}>{children}</ClockContext.Provider>;
}

/** Null hors de la box, ou tant qu'elle n'a pas répondu. */
export const useBoxClock = () => useContext(ClockContext);

/** L'heure du téléphone, qui avance toute seule à l'écran. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** « 4 minutes », « 2 heures et 5 minutes », « 3 jours et 1 heure » : les deux plus grandes unités. */
export function formatGap(ms: number, lang: string): string {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  const hours = Math.floor(minutes / 60);
  const parts: [number, string][] = hours < 24
    ? [[hours, "hour"], [minutes % 60, "minute"]]
    : [[Math.floor(hours / 24), "day"], [hours % 24, "hour"]];
  const texts = parts.filter(([n]) => n > 0)
    .map(([n, unit]) => new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "long" }).format(n));
  return new Intl.ListFormat(lang).format(texts);
}
