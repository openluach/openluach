import { ApiError } from "@/lib/errors";

/**
 * La même administration, servie par openluach.com et non par la box : elle lui parle à travers le relais.
 * Chaque demande est chiffrée ici et déchiffrée par la box ; le relais n'en voit que des octets.
 * Le format est décrit dans android/board/…/RemoteSeal.kt, qui fait la même chose de l'autre côté.
 */
export const REMOTE = import.meta.env.MODE === "remote";

const VERSION = 1;
const PAIR = 1;
const CALL = 2;
const IV = 12;
/** La box a redémarré, ou la demande a déjà servi : rien n'a été exécuté. */
const STALE = 425;
/** La box n'accepte que quelques demandes à la fois. */
const PARALLEL = 4;

export interface Link { box: string; device: string; key: CryptoKey }
interface Head { id: string; status: number; type?: string | null; epoch: string }

const LINK = /^#([0-9a-f]{32})\.([0-9a-f]{32})$/;
const text = new TextEncoder();

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (b) => parseInt(b, 16));
const random = (count: number) => crypto.getRandomValues(new Uint8Array(count));

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const aes = (raw: BufferSource) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

async function seal(key: CryptoKey, about: string, head: object, body: Uint8Array) {
  const json = text.encode(JSON.stringify(head));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, json.length);
  const iv = random(IV);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: text.encode(about) }, key, join(size, json, body));
  return join(iv, new Uint8Array(sealed));
}

async function open(key: CryptoKey, about: string, sealed: Uint8Array<ArrayBuffer>): Promise<{ head: Head; body: Uint8Array<ArrayBuffer> }> {
  const plain = new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.slice(0, IV), additionalData: text.encode(about) }, key, sealed.slice(IV)));
  const size = new DataView(plain.buffer).getUint32(0);
  return { head: JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + size))), body: plain.slice(4 + size) };
}

/** La clé de l'association, tirée du secret du QR code (HKDF-SHA256). */
async function pairingKey(secret: Uint8Array<ArrayBuffer>, box: string) {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return aes(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: unhex(box), info: text.encode("openluach pair 1") }, base, 256));
}

/** Passe un message au relais et attend la réponse de la box. */
async function exchange(box: string, message: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const response = await globalThis.fetch(`/relay/box/${box}`, {
    method: "POST", body: message, signal, credentials: "omit", headers: { "Content-Type": "application/octet-stream" },
  });
  if (response.status === 404) throw new ApiError("offline", 0);
  if (response.status === 413) throw new ApiError("too_large", 413);
  if (response.status === 504) throw new ApiError("timeout_write", 0);
  if (!response.ok) throw new ApiError("relay_busy", 0);
  const reply = new Uint8Array(await response.arrayBuffer());
  if (reply[0] !== VERSION) throw new ApiError("network", 0);
  return reply;
}

// ---- ce que ce navigateur garde ----

/** La clé reste dans le navigateur, qui ne la redonne jamais en clair, même à cette page. */
function store<T>(mode: IDBTransactionMode, act: (links: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const opening = indexedDB.open("openluach", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("links");
    opening.onerror = () => fail(opening.error);
    opening.onsuccess = () => {
      const transaction = opening.result.transaction("links", mode);
      const request = act(transaction.objectStore("links"));
      transaction.oncomplete = () => { opening.result.close(); done(request.result); };
      transaction.onabort = () => { opening.result.close(); fail(transaction.error); };
    };
  });
}

export const memory = {
  load: () => store<Link | undefined>("readonly", (s) => s.get("box")),
  save: (link: Link) => store("readwrite", (s) => s.put(link, "box")),
};

let link: Link | undefined;
let epoch = "";
/** Pourquoi le QR code n'a pas marché, pour le dire à l'écran. */
let problem: ApiError | null = null;
export const pairingProblem = () => problem;

async function pairWith(box: string, secret: string) {
  const device = hex(random(8));
  const raw = random(32);
  const id = hex(random(16));
  const key = await pairingKey(unhex(secret), box);
  const sealed = await seal(key, `pair ${box} ${device}`, { id, agent: navigator.userAgent }, raw);
  const next: Link = { box, device, key: await aes(raw) };
  const reply = await exchange(box, join(Uint8Array.of(VERSION, PAIR), unhex(device), sealed));
  if (reply[1] !== PAIR) throw new ApiError("old_link", 0);
  const { head } = await open(key, `paired ${box} ${device} ${id}`, reply.slice(2));
  if (head.status !== 200) throw new ApiError("server", 500);
  link = next;
  epoch = head.epoch;
  await memory.save(next);
  // Demande au navigateur de ne pas faire le ménage ici. Il peut refuser : il faudra alors un nouveau QR code.
  void navigator.storage?.persist?.().catch(() => false);
}

let starting: Promise<void> | undefined;

/** Retrouve la box associée, ou s'associe si la page vient d'être ouverte par le QR code. */
export function start(): Promise<void> {
  return (starting ??= (async () => {
    const [, box, secret] = LINK.exec(window.location.hash) ?? [];
    // Le secret ne doit rester ni dans l'adresse ni dans l'historique.
    if (box) window.history.replaceState(null, "", window.location.pathname);
    link = await memory.load().catch(() => undefined);
    if (!box) return;
    try {
      await pairWith(box, secret);
    } catch (e) {
      problem = e instanceof ApiError ? e : new ApiError("network", 0);
    }
  })());
}

/**
 * Un QR code lu pendant que la page est déjà ouverte ne la recharge pas de lui-même. À appeler avant que les
 * pages ne s'affichent : elles écoutent aussi l'adresse, et effaceraient ce lien qu'elles ne connaissent pas.
 */
export function watchLinks() {
  window.addEventListener("popstate", (event) => {
    if (!LINK.test(window.location.hash)) return;
    event.stopImmediatePropagation();
    window.location.reload();
  });
}

// ---- demandes ----

let running = 0;
const queue: (() => void)[] = [];

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((go) => queue.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

/** Remplace `fetch` : même demande, même réponse, mais par le relais. Un appareil inconnu de la box reçoit 401. */
export async function tunnel(request: Request, signal?: AbortSignal): Promise<Response> {
  await start();
  const { pathname, search } = new URL(request.url);
  const body = new Uint8Array(await request.arrayBuffer());
  const type = request.headers.get("Content-Type") ?? undefined;
  return turn(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      signal?.throwIfAborted();
      if (!link) break;
      const { box, device, key } = link;
      const id = hex(random(16));
      const sealed = await seal(key, `call ${box} ${device}`, { id, epoch, method: request.method, path: pathname + search, type }, body);
      const reply = await exchange(box, join(Uint8Array.of(VERSION, CALL), unhex(device), sealed), signal);
      if (reply[1] !== CALL) break;
      const answer = await open(key, `reply ${box} ${device} ${id}`, reply.slice(2));
      epoch = answer.head.epoch;
      if (answer.head.status === STALE) continue;
      return new Response(answer.body.length > 0 ? answer.body : null, {
        status: answer.head.status, headers: answer.head.type ? { "Content-Type": answer.head.type } : {},
      });
    }
    return new Response('{"error":"unauthorized"}', { status: 401, headers: { "Content-Type": "application/json" } });
  });
}
