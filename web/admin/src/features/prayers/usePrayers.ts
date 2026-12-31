import { useCallback } from "react";
import { api } from "@/lib/api";
import { apiError } from "@/lib/errors";
import { useResourceCRUD } from "@/lib/useResourceCRUD";
import type { components } from "@openluach/shared";

export type Prayer = components["schemas"]["Prayer"];
export type PrayerInput = components["schemas"]["PrayerInput"];
export type PrayerTime = components["schemas"]["PrayerTime"];

export function usePrayers() {
  const crud = useResourceCRUD<Prayer, PrayerInput>({
    list: async () => {
      const { data, error, response } = await api.GET("/api/admin/prayers");
      if (error || !data) throw apiError(error, response);
      return data.items;
    },
    create: async (input) => {
      const { data, error, response } = await api.POST("/api/admin/prayers", { body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    update: async (id, input) => {
      const { data, error, response } = await api.PATCH("/api/admin/prayers/{id}", { params: { path: { id } }, body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    remove: async (id) => {
      const { error, response } = await api.DELETE("/api/admin/prayers/{id}", { params: { path: { id } } });
      if (response.status >= 400) throw apiError(error, response);
    },
  });
  const { refresh } = crud;

  const reorder = useCallback(async (ids: number[]) => {
    const { error, response } = await api.POST("/api/admin/prayers/reorder", { body: { ids } });
    if (response.status >= 400) throw apiError(error, response);
    await refresh();
  }, [refresh]);

  return { ...crud, reorder };
}
