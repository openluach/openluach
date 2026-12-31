import { api } from "@/lib/api";
import { apiError } from "@/lib/errors";
import { useResourceCRUD } from "@/lib/useResourceCRUD";
import type { components } from "@openluach/shared";

export type UrgentAlert = components["schemas"]["UrgentAlert"];
export type UrgentAlertInput = components["schemas"]["UrgentAlertInput"];

export function useAlerts() {
  return useResourceCRUD<UrgentAlert, UrgentAlertInput>({
    list: async () => {
      const { data, error, response } = await api.GET("/api/admin/urgent-alerts", { params: { query: { limit: 200, offset: 0 } } });
      if (error || !data) throw apiError(error, response);
      return data.items;
    },
    create: async (input) => {
      const { data, error, response } = await api.POST("/api/admin/urgent-alerts", { body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    update: async (id, input) => {
      const { data, error, response } = await api.PATCH("/api/admin/urgent-alerts/{id}", { params: { path: { id } }, body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    remove: async (id) => {
      const { error, response } = await api.DELETE("/api/admin/urgent-alerts/{id}", { params: { path: { id } } });
      if (error || response.status >= 400) throw apiError(error, response);
    },
  });
}

export async function dismissAlert(id: number): Promise<void> {
  const { error, response } = await api.POST("/api/admin/urgent-alerts/{id}/dismiss", { params: { path: { id } } });
  if (error || response.status >= 400) throw apiError(error, response);
}
