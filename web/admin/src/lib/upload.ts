import { reportSessionLost, sessionNow } from "@/lib/api";
import { ApiError, apiError } from "@/lib/errors";

/** Un peu plus que la box, pour que ce soit elle qui dise que l'envoi est trop long. */
const TIMEOUT_MS = 11 * 60_000;

/**
 * Envoie un gros fichier tel quel, en disant où il en est, de 0 à 1 : `fetch` ne le permet pas.
 * [type] est imposé, car certains téléphones ne reconnaissent pas le fichier. Arrêter [signal] arrête l'envoi.
 */
export function uploadFile<T>(path: string, file: Blob, type: string, onProgress: (part: number) => void, signal: AbortSignal): Promise<T> {
  return new Promise((done, fail) => {
    const xhr = new XMLHttpRequest();
    const session = sessionNow();
    const stop = () => xhr.abort();
    xhr.open("POST", path);
    xhr.setRequestHeader("Content-Type", type);
    xhr.timeout = TIMEOUT_MS;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let body: unknown;
      try { body = JSON.parse(xhr.responseText); } catch { body = undefined; }
      if (xhr.status >= 200 && xhr.status < 300 && body) return done(body as T);
      if (xhr.status === 401) reportSessionLost(session);
      fail(apiError(body, { status: xhr.status }));
    };
    xhr.onerror = () => fail(new ApiError("network", 0));
    xhr.ontimeout = () => fail(new ApiError("too_slow", 0));
    xhr.onabort = () => fail(new ApiError("aborted", 0));
    xhr.onloadend = () => signal.removeEventListener("abort", stop);
    signal.addEventListener("abort", stop);
    if (signal.aborted) return fail(new ApiError("aborted", 0));
    xhr.send(file);
  });
}
