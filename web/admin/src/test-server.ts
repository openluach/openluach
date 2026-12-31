import { vi } from "vitest";
import type { Layout } from "@/lib/layoutDraft";

export interface Call { method: string; path: string; body: unknown }
export type Reply = [status: number, body?: unknown];

/** Faux serveur pour les tests : une réponse par « MÉTHODE /chemin ». Une route absente répond 404. */
export function fakeServer(routes: Record<string, Reply | ((body: any) => Reply | Promise<Reply>)>) {
  const calls: Call[] = [];
  const server = { calls, routes, down: false };
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    if (server.down) throw new TypeError("Failed to fetch");
    const req = input as Request;
    const path = new URL(req.url).pathname;
    const type = req.headers.get("Content-Type") ?? "";
    const text = await req.text();
    const body = type.startsWith("image/") ? { type, text } : text ? JSON.parse(text) : undefined;
    calls.push({ method: req.method, path, body });
    const route = routes[`${req.method} ${path}`] ?? [404, { error: "not_found" }];
    const [status, reply] = typeof route === "function" ? await route(body) : route;
    return reply === undefined
      ? new Response(null, { status, headers: { "Content-Length": "0" } })
      : new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status });
  }) as typeof fetch;
  return server;
}

export const SITE = {
  name: "בית כנסת לדוגמה", latitude: 31.7781, longitude: 35.2354, elevation_m: 754, timezone: "Asia/Jerusalem",
  primary_language: "he", active_template_h: "shul_h", active_template_v: "classic_v", shabbat_mode: "board" as "board" | "static_frozen",
  show_seconds: false, candle_lighting_offset_min: 40, havdalah_opinion: "tset_8.5deg",
  theme: "modern_dark", city_id: "jerusalem", israel: true, vertical: false,
  layout: {
    mode: "panels", right: "weekday", left: "shabbat", bottom: "day_times", countdown: true, next_service: true,
    screens: ["occasion", "weekday", "shabbat", "day_times", "memorials", "holy_times", "announcements", "events", "halakha", "sponsors"]
      .map((type) => ({ type, on: true, seconds: 12, full: type === "occasion" || type === "announcements" })),
  } as Layout,
};

/** Une box déjà appairée. */
export const BOX = {
  "GET /api/admin/me": [200, { authenticated: true }] as Reply,
  "GET /api/admin/site": [200, SITE] as Reply,
  "GET /api/admin/shabbat-state": [200, { state: "normal" }] as Reply,
  "GET /api/admin/import-report": [200, { warnings: [] }] as Reply,
};
