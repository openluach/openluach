import { afterEach, beforeEach, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import { prepareImage } from "./media";

/** Un faux canvas : jsdom n'en a pas. Le vrai dessin se vérifie dans un navigateur. */
let size = [0, 0];
let alpha = 255;
let bytesPerPixel = 0;
const encoded: [type: string, width: number, height: number][] = [];

beforeEach(() => {
  encoded.length = 0;
  vi.stubGlobal("Image", class {
    onload = () => {}; onerror = () => {};
    get naturalWidth() { return size[0]; }
    get naturalHeight() { return size[1]; }
    set src(url: string) { queueMicrotask(url.startsWith("data:image/") ? this.onload : this.onerror); }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => {}, getImageData: () => ({ data: [0, 0, 0, 255, 0, 0, 0, alpha] }) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done, type) {
    encoded.push([type!, this.width, this.height]);
    done({ size: this.width * this.height * bytesPerPixel, type } as Blob);
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const photo = (type = "image/jpeg") => new Blob(["x"], { type });

it("réduit à 1920 pixels, en JPEG", async () => {
  [size, alpha, bytesPerPixel] = [[2000, 4000], 255, 0.3];
  expect((await prepareImage(photo())).type).toBe("image/jpeg");
  expect(encoded).toEqual([["image/jpeg", 960, 1920]]);
});

it("n'agrandit pas, garde la transparence, et réduit encore si c'est trop lourd", async () => {
  [size, alpha, bytesPerPixel] = [[1600, 1200], 0, 3];
  const image = await prepareImage(photo("image/png"));
  expect(encoded[0]).toEqual(["image/png", 1600, 1200]);
  expect(encoded.length).toBeGreaterThan(1);
  expect(image.size).toBeLessThanOrEqual(3 * 1024 * 1024);
});

it("dit qu'un fichier ne se lit pas", async () => {
  await expect(prepareImage(photo("text/plain"))).rejects.toThrow(i18n.t("media.unreadable"));
});

it("un logo tient dans 800 pixels, et un PNG le reste même sans transparence", async () => {
  [size, alpha, bytesPerPixel] = [[1600, 400], 255, 1];
  await prepareImage(photo("image/png"), true);
  await prepareImage(photo("image/jpeg"), true);
  await prepareImage(photo("image/png"));
  expect(encoded).toEqual([["image/png", 800, 200], ["image/jpeg", 800, 200], ["image/jpeg", 1600, 400]]);
});
