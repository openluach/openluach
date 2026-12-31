import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: { "@": path.resolve(__dirname, "./src") },
    },
    base: "/display/",
    build: { outDir: "dist", emptyOutDir: true, target: "chrome61" },
    server: {
        port: 5174,
        proxy: {
            "/api": "http://localhost:8080",
        },
    },
    test: { environment: "jsdom", setupFiles: ["./src/test-setup.ts"] },
});
