// web/display/src/core/ws.ts
import type { WSEvent } from "./types";

export interface ReconnectingHandle {
  close: () => void;
}

export interface Options {
  onEvent: (ev: WSEvent) => void;
  onStatus?: (s: "open" | "closed" | "error") => void;
  ctor?: (url: string) => WebSocket; // tests injection
  initialDelayMs?: number;
  maxDelayMs?: number;
}

export function createReconnectingWS(url: string, opts: Options): ReconnectingHandle {
  const initial = opts.initialDelayMs ?? 1_000;
  const max = opts.maxDelayMs ?? 30_000;
  const ctor = opts.ctor ?? ((u) => new WebSocket(u));

  let closed = false;
  let ws: WebSocket | null = null;
  let delay = initial;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    ws = ctor(url);

    const onOpen = () => {
      delay = initial;
      opts.onStatus?.("open");
    };
    const onMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : null;
        if (data && typeof data === "object" && "type" in data) {
          opts.onEvent(data as WSEvent);
        }
      } catch {
        /* ignore malformed */
      }
    };
    // Une connexion ratée signale « error » puis « close » : une seule reconnexion pour les deux,
    // sinon chaque échec doublerait leur nombre jusqu'à saturer le serveur.
    let over = false;
    const onCloseOrErr = (type: "closed" | "error") => () => {
      opts.onStatus?.(type);
      if (over) return;
      over = true;
      ws = null;
      if (closed) return;
      reconnectTimer = setTimeout(() => {
        connect();
        delay = Math.min(delay * 2, max);
      }, delay);
    };

    ws.addEventListener("open", onOpen);
    ws.addEventListener("message", onMessage);
    ws.addEventListener("close", onCloseOrErr("closed"));
    ws.addEventListener("error", onCloseOrErr("error"));
  };

  connect();

  return {
    close: () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    },
  };
}
