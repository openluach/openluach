import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Link } from "./remote";

// Une fausse box, qui fait ce que fait RemoteSeal.kt : elle ouvre la demande, répond, et change d'époque.
const enc = new TextEncoder();
const unhex = (s: string) => Uint8Array.from(s.match(/../g)!, (b) => parseInt(b, 16));
const SECRET = "00112233445566778899aabbccddeeff";
const BOX = "ffeeddccbbaa99887766554433221100";

async function decode(key: CryptoKey, about: string, sealed: Uint8Array<ArrayBuffer>) {
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12), additionalData: enc.encode(about) }, key, sealed.slice(12)));
  const size = new DataView(plain.buffer).getUint32(0);
  return { head: JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + size))), body: plain.slice(4 + size) };
}

async function encode(key: CryptoKey, about: string, kind: number, head: object, body = "") {
  const json = enc.encode(JSON.stringify(head));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new Uint8Array([0, 0, json.length >> 8, json.length & 255, ...json, ...enc.encode(body)]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(about) }, key, plain));
  return new Uint8Array([1, kind, ...iv, ...sealed]);
}

function fakeBox() {
  const box = { epoch: "e1", key: undefined as CryptoKey | undefined, calls: [] as string[], down: 0, used: false };
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(url).toBe(`/relay/box/${BOX}`);
    if (box.down) return new Response("{}", { status: box.down });
    const message = new Uint8Array(init!.body as Uint8Array<ArrayBuffer>);
    const device = Array.from(message.slice(2, 10), (b) => b.toString(16).padStart(2, "0")).join("");
    if (message[1] === 1) {
      if (box.used) return new Response(new Uint8Array([1, 3]));
      const base = await crypto.subtle.importKey("raw", unhex(SECRET), "HKDF", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: unhex(BOX), info: enc.encode("openluach pair 1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      const { head, body } = await decode(key, `pair ${BOX} ${device}`, message.slice(10));
      box.key = await crypto.subtle.importKey("raw", body, "AES-GCM", false, ["encrypt", "decrypt"]);
      box.used = true;
      return new Response(await encode(key, `paired ${BOX} ${device} ${head.id}`, 1, { id: head.id, status: 200, epoch: box.epoch }));
    }
    if (!box.key) return new Response(new Uint8Array([1, 3]));
    const { head, body } = await decode(box.key, `call ${BOX} ${device}`, message.slice(10));
    const fresh = head.epoch === box.epoch;
    if (fresh) box.calls.push(`${head.method} ${head.path} ${new TextDecoder().decode(body)}`);
    return new Response(await encode(box.key, `reply ${BOX} ${device} ${head.id}`, 2,
      { id: head.id, status: fresh ? 200 : 425, type: fresh ? "application/json" : null, epoch: box.epoch }, fresh ? '{"ok":1}' : ""));
  }) as typeof fetch;
  return box;
}

let saved: Link | undefined;

/** Ouvre la page comme après un rechargement. */
async function open(hash = "") {
  vi.resetModules();
  const remote = await import("./remote");
  remote.memory.load = async () => saved;
  remote.memory.save = async (link) => { saved = link; return "box"; };
  window.history.replaceState(null, "", `/tele/${hash}`);
  await remote.start();
  return remote;
}

const ask = (method = "GET", body?: string) => new Request("http://localhost/api/admin/site?a=1", { method, body });

describe("remote access", () => {
  beforeEach(() => { saved = undefined; });

  it("pairs from the QR code, forgets the secret, then talks to the box", async () => {
    const box = fakeBox();
    const remote = await open(`#${BOX}.${SECRET}`);
    expect(remote.pairingProblem()).toBeNull();
    expect(window.location.hash).toBe("");
    expect(saved!.key.extractable).toBe(false);
    const response = await remote.tunnel(ask("PATCH", '{"name":"x"}'));
    expect([response.status, await response.json()]).toEqual([200, { ok: 1 }]);
    expect(box.calls).toEqual(['PATCH /api/admin/site?a=1 {"name":"x"}']);
  });

  it("starts again after the box restarted, running the request once", async () => {
    const box = fakeBox();
    await open(`#${BOX}.${SECRET}`);
    const remote = await open();
    box.epoch = "e2";
    expect((await remote.tunnel(ask())).status).toBe(200);
    expect(box.calls).toHaveLength(1);
  });

  it("says why it cannot work", async () => {
    const box = fakeBox();
    expect((await (await open()).tunnel(ask())).status).toBe(401);
    box.used = true;
    expect((await open(`#${BOX}.${SECRET}`)).pairingProblem()?.code).toBe("old_link");
    box.used = false;
    const remote = await open(`#${BOX}.${SECRET}`);
    box.key = undefined; // retiré de la liste des appareils
    expect((await remote.tunnel(ask())).status).toBe(401);
    box.down = 404;
    await expect(remote.tunnel(ask())).rejects.toMatchObject({ code: "offline" });
  });

  it("sends only a few requests at a time", async () => {
    fakeBox();
    const remote = await open(`#${BOX}.${SECRET}`);
    const real = globalThis.fetch;
    let now = 0, most = 0;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
      most = Math.max(most, ++now);
      try { await new Promise((r) => setTimeout(r, 5)); return await real(...args); } finally { now--; }
    }) as typeof fetch;
    const all = await Promise.all(Array.from({ length: 12 }, () => remote.tunnel(ask())));
    expect(all.every((r) => r.status === 200)).toBe(true);
    expect(most).toBe(4);
  });
});
