import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { components } from "@openluach/shared";
import { api } from "@/lib/api";
import { deviceZone, knownZone } from "@/lib/dates";
import { apiError, messageOf } from "@/lib/errors";
import { useReload } from "@/lib/useReload";

export type SiteConfig = components["schemas"]["SiteConfig"];
export type SiteConfigInput = components["schemas"]["SiteConfigInput"];

interface SiteContextValue {
  site: SiteConfig | null;
  /** Augmente à chaque réponse reçue du serveur. */
  version: number;
  error: string | null;
  /** Relit les réglages. Null si la lecture a échoué. [fresh] : ne pas se contenter d'une lecture déjà partie. */
  reload: (fresh?: boolean) => Promise<SiteConfig | null>;
  /** Enregistre et renvoie les réglages tels que le serveur les a gardés. */
  save: (input: SiteConfigInput) => Promise<SiteConfig>;
}

const SiteContext = createContext<SiteContextValue | null>(null);

/** Les réglages de la box, partagés par les pages et relus quand on revient sur l'onglet. */
export function SiteProvider({ children }: { children: ReactNode }) {
  const [{ site, version }, setLoaded] = useState<{ site: SiteConfig | null; version: number }>({ site: null, version: 0 });
  const [error, setError] = useState<string | null>(null);
  const reading = useRef<Promise<SiteConfig | null> | null>(null);

  const receive = useCallback((data: SiteConfig) => {
    setLoaded((l) => ({ site: data, version: l.version + 1 }));
    setError(null);
  }, []);

  const read = useCallback(async (): Promise<SiteConfig> => {
    const { data, error, response } = await api.GET("/api/admin/site");
    if (error || !data) throw apiError(error, response);
    return data;
  }, []);

  const reload = useCallback((fresh = false) => {
    if (reading.current && !fresh) return reading.current;
    // Si un enregistrement répond ou qu'une autre lecture part entre-temps, cette lecture est peut-être plus ancienne : on l'ignore.
    const settle = (apply: () => void) => {
      if (reading.current !== run) return;
      reading.current = null;
      apply();
    };
    const run: Promise<SiteConfig | null> = read().then(
      (data) => { settle(() => receive(data)); return data; },
      (e) => { settle(() => setError(messageOf(e))); return null; },
    );
    reading.current = run;
    return run;
  }, [read, receive]);

  const save = useCallback(async (input: SiteConfigInput) => {
    const { data, error, response } = await api.PATCH("/api/admin/site", { body: input });
    if (error || !data) throw apiError(error, response);
    reading.current = null;
    receive(data);
    return data;
  }, [receive]);

  useReload(reload);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [reload]);

  return <SiteContext.Provider value={{ site, version, error, reload, save }}>{children}</SiteContext.Provider>;
}

export function useSite() {
  const ctx = useContext(SiteContext);
  if (!ctx) throw new Error("useSite must be used within SiteProvider");
  return ctx;
}

/** Comme useSite, mais relit les réglages à l'ouverture de la page ; `fresh` devient vrai une fois relus. */
export function useFreshSite() {
  const ctx = useSite();
  const { version, reload } = ctx;
  const [opening] = useState(version);
  useEffect(() => { void reload(); }, [reload]);
  return { ...ctx, fresh: version > opening };
}

/** Langue proposée pour un nouveau contenu : celle du tableau si on la connaît. */
export function useContentLanguage(): string {
  return useContext(SiteContext)?.site?.primary_language ?? "fr";
}

/** Fuseau des heures saisies et affichées : celui de la synagogue sur la box, sinon celui de l'appareil. */
export function useBoardZone(): string {
  const zone = useContext(SiteContext)?.site?.timezone;
  return zone && knownZone(zone) ? zone : deviceZone();
}

/** Où passe ce contenu d'après la mise en page ; indéfini tant qu'on ne le sait pas. */
export function useBoardPlaces(content: "announcements" | "classes" | "day_times"): { rotation: boolean; panel: boolean } | undefined {
  const layout = useContext(SiteContext)?.site?.layout;
  return layout && {
    rotation: layout.screens.some((s) => s.type === content && s.on),
    panel: layout.mode !== "full" && [layout.left, layout.right, layout.bottom].includes(content),
  };
}

/** La synagogue est-elle en Israël ? Indéfini tant qu'on ne le sait pas. */
export function useBoardInIsrael(): boolean | undefined {
  return useContext(SiteContext)?.site?.israel;
}
