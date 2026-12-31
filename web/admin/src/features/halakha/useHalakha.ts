import { api } from "@/lib/api";
import { apiError } from "@/lib/errors";
import { useResourceCRUD } from "@/lib/useResourceCRUD";
import type { components } from "@openluach/shared";

export type Halakha = components["schemas"]["Halakha"];
export type HalakhaInput = components["schemas"]["HalakhaInput"];

export function useHalakha() {
  return useResourceCRUD<Halakha, HalakhaInput>({
    list: async () => {
      const { data, error, response } = await api.GET("/api/admin/halakha", { params: { query: { limit: 200, offset: 0 } } });
      if (error || !data) throw apiError(error, response);
      return data.items;
    },
    create: async (input) => {
      const { data, error, response } = await api.POST("/api/admin/halakha", { body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    update: async (id, input) => {
      const { data, error, response } = await api.PATCH("/api/admin/halakha/{id}", { params: { path: { id } }, body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    remove: async (id) => {
      const { error, response } = await api.DELETE("/api/admin/halakha/{id}", { params: { path: { id } } });
      if (error || response.status >= 400) throw apiError(error, response);
    },
  });
}
