import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@openluach/shared";
import { ApiError } from "@/lib/errors";
import { REMOTE, tunnel } from "@/lib/remote";

/** Par Internet, le relais attend lui-même la box 30 secondes. */
const READ_TIMEOUT_MS = REMOTE ? 40_000 : 10_000;
/** Plus long : abandonner un enregistrement laisse un doute sur ce qui a été gardé. */
const WRITE_TIMEOUT_MS = REMOTE ? 60_000 : 30_000;
/** Autant que la box. */
const IMAGE_TIMEOUT_MS = REMOTE ? 120_000 : 60_000;
/** La box relit ou réécrit tout, images comprises : jusqu'à 220 Mo. */
const BACKUP_TIMEOUT_MS = 5 * 60_000;

/**
 * Envoie la requête et lit toute la réponse. Une panne, une réponse coupée en route ou un délai
 * dépassé deviennent une ApiError ; le reste du code ne voit que des réponses complètes.
 */
export async function send(request: Request): Promise<Response> {
  const reading = request.method === "GET";
  const image = request.headers.get("Content-Type")?.startsWith("image/");
  const backup = new URL(request.url).pathname.startsWith("/api/admin/backup/");
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ApiError(reading ? "timeout" : "timeout_write", 0));
      abort.abort();
    }, backup ? BACKUP_TIMEOUT_MS : reading ? READ_TIMEOUT_MS : image ? IMAGE_TIMEOUT_MS : WRITE_TIMEOUT_MS);
  });
  const complete = async () => {
    const response = await (REMOTE ? tunnel(request, abort.signal) : globalThis.fetch(request, { signal: abort.signal }));
    const body = await response.arrayBuffer();
    return new Response(body.byteLength > 0 ? body : null, {
      status: response.status, statusText: response.statusText, headers: response.headers,
    });
  };
  try {
    return await Promise.race([late, complete()]);
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError("network", 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = createClient<paths>({ baseUrl: window.location.origin, credentials: "include", fetch: send });

// Ces adresses répondent 401 pour dire « mauvais code » ou « pas connecté », pas « session perdue ».
const AUTH_PATHS = ["/api/admin/info", "/api/admin/me", "/api/admin/pair", "/api/admin/login", "/api/admin/password", "/api/admin/logout"];

type Listener = () => void;

function subscribe(listeners: Set<Listener>, listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const lost = new Set<Listener>();
const opened = new Set<Listener>();

/** Prévient quand le serveur ne reconnaît plus la session (appareil révoqué, session expirée). */
export const onSessionLost = (listener: Listener) => subscribe(lost, listener);

/** Prévient quand on vient de se connecter : les pages restées ouvertes rechargent leurs données. */
export const onSessionOpened = (listener: Listener) => subscribe(opened, listener);

// Un refus qui arrive après une reconnexion parle de l'ancienne session : on l'ignore.
let session = 0;
const sentDuring = new WeakMap<Request, number>();

export function sessionOpened() {
  session++;
  opened.forEach((l) => l());
}

export const sessionNow = () => session;

/** Un refus reçu hors de `api`, pour une demande partie pendant la session [during]. */
export function reportSessionLost(during: number) {
  if (during === session) lost.forEach((l) => l());
}

const sessionWatcher: Middleware = {
  onRequest({ request }) {
    sentDuring.set(request, session);
    return undefined;
  },
  onResponse({ request, response, schemaPath }) {
    if (response.status === 401 && !AUTH_PATHS.includes(schemaPath) && sentDuring.has(request)) reportSessionLost(sentDuring.get(request)!);
    return undefined;
  },
};
api.use(sessionWatcher);
