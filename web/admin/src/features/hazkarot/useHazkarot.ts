import { api } from "@/lib/api";
import { apiError } from "@/lib/errors";
import { useResourceCRUD } from "@/lib/useResourceCRUD";
import type { components } from "@openluach/shared";

export type Hazkara = components["schemas"]["Hazkara"];
export type HazkaraInput = components["schemas"]["HazkaraInput"];

export function useHazkarot() {
  return useResourceCRUD<Hazkara, HazkaraInput>({
    list: async () => {
      const { data, error, response } = await api.GET("/api/admin/hazkarot");
      if (error || !data) throw apiError(error, response);
      return data.items;
    },
    create: async (input) => {
      const { data, error, response } = await api.POST("/api/admin/hazkarot", { body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    update: async (id, input) => {
      const { data, error, response } = await api.PATCH("/api/admin/hazkarot/{id}", { params: { path: { id } }, body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    remove: async (id) => {
      const { error, response } = await api.DELETE("/api/admin/hazkarot/{id}", { params: { path: { id } } });
      if (response.status >= 400) throw apiError(error, response);
    },
  });
}
