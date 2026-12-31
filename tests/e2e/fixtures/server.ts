import { test as base, expect, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(process.cwd().replace(/\/tests\/e2e$/, ""));
const PORT = 8290;

export interface Box {
  display: string;
  admin: string;
  code: string;
  /** Ouvre l'écran comme si on était à cet instant. */
  showAt: (page: Page, instant: string) => Promise<void>;
}

/** Une vraie box, sans Android : le même serveur, avec des données vides à chaque test. */
export const test = base.extend<{ box: Box }>({
  // eslint-disable-next-line no-empty-pattern
  box: async ({}, use) => {
    const data = mkdtempSync(join(tmpdir(), "openluach-e2e-"));
    const classpath = readFileSync(join(root, "android/board/build/dev-classpath.txt"), "utf8");
    const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin/java") : "java";
    const dirs = ["web/display/dist", "assets/themes", "web/admin/dist"].map((d) => join(root, d));
    const process_ = spawn(java, ["-cp", classpath, "com.openluach.board.DevServerKt", ...dirs, String(PORT), data], { stdio: ["ignore", "pipe", "inherit"] });
    try {
      const { admin, code } = await new Promise<{ admin: string; code: string }>((done, fail) => {
        let text = "";
        const timer = setTimeout(() => fail(new Error(`la box ne démarre pas :\n${text}`)), 20_000);
        process_.on("exit", (status) => fail(new Error(`la box s'est arrêtée (${status}) :\n${text}`)));
        process_.stdout.on("data", (chunk) => {
          text += chunk;
          const admin = /Administration : (http:\/\/[^/]+)/.exec(text)?.[1];
          const code = /Code : (\d+)/.exec(text)?.[1];
          if (admin && code) { clearTimeout(timer); done({ admin, code }); }
        });
      });
      const display = `http://127.0.0.1:${PORT}`;
      await use({
        display, admin, code,
        showAt: async (page, instant) => {
          await page.route("**/api/display/data*", (r) => r.continue({ url: `${display}/api/display/data?now=${encodeURIComponent(instant)}` }));
          await page.goto(`${display}/display/h`);
        },
      });
    } finally {
      process_.kill();
      rmSync(data, { recursive: true, force: true });
    }
  },
});

export { expect };
