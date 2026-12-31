import { api } from "@/lib/api";
import { ApiError, apiError } from "@/lib/errors";
import i18n from "@/lib/i18n";

/** Limite de la box. */
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 1920;
const LOGO_SIDE = 800;

/** Les formats que l'appareil sait lire ; un iPhone convertit alors lui-même ses photos HEIC en JPEG. */
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif";

export const mediaUrl = (id: number) => `/api/media/${id}`;

/**
 * Lit l'image par une adresse « data: », la seule que la page de la box accepte pour un fichier de
 * l'appareil. Le navigateur la redresse lui-même.
 */
async function decode(file: Blob): Promise<HTMLImageElement> {
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = fail;
    image.src = url;
  });
}

function draw(image: HTMLImageElement, maxSide: number): { canvas: HTMLCanvasElement; transparent: boolean } {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let transparent = false;
  for (let i = 3; i < data.length && !transparent; i += 4) transparent = data[i] < 255;
  return { canvas, transparent };
}

/**
 * Redessine l'image : droite, assez petite, et sans rien de ce que la photo disait d'autre, comme
 * l'endroit où elle a été prise. PNG si une partie est transparente, sinon JPEG. [logo] : plus petite,
 * et un PNG le reste, car le JPEG salit les aplats et les lettres.
 */
export async function prepareImage(file: Blob, logo = false): Promise<Blob> {
  const unreadable = () => new Error(i18n.t("media.unreadable"));
  const image = await decode(file).catch(() => { throw unreadable(); });
  for (let side = logo ? LOGO_SIDE : MAX_SIDE; side >= 320; side = Math.round(side * 0.75)) {
    const { canvas, transparent } = draw(image, side);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, transparent || (logo && file.type === "image/png") ? "image/png" : "image/jpeg", 0.88));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw unreadable();
}

/** Envoie le fichier tel quel dans le corps et renvoie son numéro. */
export async function uploadImage(image: Blob): Promise<number> {
  const { data, error, response } = await api.POST("/api/admin/media", {
    // Le contrat ne sait décrire un fichier que comme du texte.
    body: image as unknown as string,
    bodySerializer: (body) => body as unknown as Blob,
    headers: { "Content-Type": image.type },
  }).catch((e) => { throw e instanceof ApiError && e.code === "timeout_write" ? new Error(i18n.t("media.timeout")) : e; });
  if (response.status === 413) throw new Error(i18n.t("media.too_large"));
  if (error || !data) throw apiError(error, response);
  if (typeof data.id !== "number") throw new ApiError("unknown", response.status);
  return data.id;
}
