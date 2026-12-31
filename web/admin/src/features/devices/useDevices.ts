import { useCallback, useState } from "react";
import { useReload } from "@/lib/useReload";
import type { components } from "@openluach/shared";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";

export type Device = components["schemas"]["Device"];

export function useDevices() {
  const [items, setItems] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { data, error, response } = await api.GET("/api/admin/devices");
      if (error || !data) throw apiError(error, response);
      setItems(data.items);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const revoke = useCallback(async (id: string) => {
    const { error, response } = await api.DELETE("/api/admin/devices/{id}", { params: { path: { id } } });
    if (response.status >= 400) throw apiError(error, response);
  }, []);

  useReload(refresh);
  return { items, loading, error, refresh, revoke };
}
