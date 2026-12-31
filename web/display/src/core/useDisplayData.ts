// web/display/src/core/useDisplayData.ts
import { useEffect, useRef, useState } from "react";
import type { DisplayConfig, DisplayData, WSEvent } from "./types";
import { syncBoardTime } from "./boardTime";
import { createReconnectingWS } from "./ws";

interface Options {
  wsURL: string | null;
  wsCtor?: (url: string) => WebSocket;
}

interface State {
  config: DisplayConfig | null;
  data: DisplayData | null;
  error: string | null;
}

export function useDisplayData(opts: Options): State {
  const [state, setState] = useState<State>({ config: null, data: null, error: null });
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let mounted = true;

    const fetchConfig = async () => {
      try {
        const r = await fetch("/api/display/config");
        if (!r.ok) throw new Error("cfg " + r.status);
        const cfg = (await r.json()) as DisplayConfig;
        if (mounted) setState((s) => ({ ...s, config: cfg }));
      } catch (e) {
        if (mounted) setState((s) => ({ ...s, error: String(e) }));
      }
    };
    const fetchData = async () => {
      try {
        const r = await fetch("/api/display/data");
        if (!r.ok) throw new Error("data " + r.status);
        const data = (await r.json()) as DisplayData;
        syncBoardTime(data.now);
        if (mounted) setState((s) => ({ ...s, data, error: null }));
      } catch (e) {
        if (mounted) setState((s) => ({ ...s, error: String(e) }));
      }
    };

    void fetchConfig();
    void fetchData();

    // Fallback polling 30s
    pollingRef.current = setInterval(() => { void fetchData(); }, 30_000);

    let wsHandle: { close: () => void } | null = null;
    if (opts.wsURL) {
      wsHandle = createReconnectingWS(opts.wsURL, {
        ctor: opts.wsCtor,
        onEvent: (ev: WSEvent) => {
          if (ev.type === "site.changed" || ev.type === "template.changed") {
            void fetchConfig();
          }
          void fetchData();
        },
      });
    }

    return () => {
      mounted = false;
      if (pollingRef.current) clearInterval(pollingRef.current);
      wsHandle?.close();
    };
  }, [opts.wsURL]);

  return state;
}
