import { api } from "@/lib/api";
import { apiError } from "@/lib/errors";
import { useResourceCRUD } from "@/lib/useResourceCRUD";
import type { components } from "@openluach/shared";

export type Announcement = components["schemas"]["Announcement"];
export type AnnouncementInput = components["schemas"]["AnnouncementInput"];

export function useAnnouncements() {
  return useResourceCRUD<Announcement, AnnouncementInput>({
    list: async () => {
      const { data, error, response } = await api.GET("/api/admin/announcements", { params: { query: { limit: 200, offset: 0 } } });
      if (error || !data) throw apiError(error, response);
      return data.items;
    },
    create: async (input) => {
      const { data, error, response } = await api.POST("/api/admin/announcements", { body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    update: async (id, input) => {
      const { data, error, response } = await api.PATCH("/api/admin/announcements/{id}", { params: { path: { id } }, body: input });
      if (error || !data) throw apiError(error, response);
      return data;
    },
    remove: async (id) => {
      const { error, response } = await api.DELETE("/api/admin/announcements/{id}", { params: { path: { id } } });
      if (error || response.status >= 400) throw apiError(error, response);
    },
  });
}
