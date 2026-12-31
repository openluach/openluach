import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";
import type { DayTimeChoice } from "./groups";

/**
 * Les horaires du jour, relus avec les réglages ([version], une fois [fresh]) : les heures dépendent
 * du lieu, et du jour si la page est restée ouverte.
 */
export function useDayTimes(fresh: boolean, version: number) {
  const [items, setItems] = useState<DayTimeChoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!fresh) return;
    let current = true;
    (async () => {
      try {
        const { data, error, response } = await api.GET("/api/admin/day-times");
        if (error || !data) throw apiError(error, response);
        if (current) { setItems(data.items); setError(null); }
      } catch (e) {
        if (current) setError(messageOf(e));
      }
    })();
    return () => { current = false; };
  }, [fresh, version, attempt]);
  return { items, error, retry: () => setAttempt((n) => n + 1) };
}
