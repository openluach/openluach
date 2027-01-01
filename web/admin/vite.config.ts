import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // « remote » : la même administration, servie par openluach.com pour l'accès par Internet.
  base: mode === "remote" ? "/tele/" : "/admin/",
  build: {
    outDir: mode === "remote" ? "dist-remote" : "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
  test: { environment: "jsdom",
    testTimeout: 20_000, setupFiles: ["./src/test-setup.ts"] },
}));
