import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { components } from "@openluach/shared";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";

type State = components["schemas"]["InternetAccess"];
const REFRESH_MS = 2000;

/** Sur le Wi-Fi : activer l'accès par Internet et y associer cet appareil, sans aller jusqu'à la télé. */
export default function InternetPage({ leave = (url: string) => window.location.assign(url) }: { leave?: (url: string) => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const { data, error, response } = await api.GET("/api/admin/internet");
      if (error || !data) throw apiError(error, response);
      setState(data);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }
  // L'état change tout seul : la télé met un instant à joindre le site, et peut perdre Internet.
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  const turn = (on: boolean) => act(async () => {
    const { data, error, response } = await api.POST("/api/admin/internet", { body: { on } });
    if (error || !data) throw apiError(error, response);
    setState(data);
  });

  const connect = () => act(async () => {
    const { data, error, response } = await api.POST("/api/admin/internet/link");
    if (error || !data) throw apiError(error, response);
    leave(data.url);
  });

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold" data-testid="internet-title">{t("internet.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("internet.intro")}</p>
      {error && <LoadError message={error} onRetry={() => void load()} />}
      {state && !state.on && <Button disabled={busy} onClick={() => void turn(true)} data-testid="internet-on">{t("internet.turn_on")}</Button>}
      {state?.on && (
        <>
          <p role="status" className={`text-sm ${state.connected ? "text-green-700" : "text-amber-700"}`} data-testid="internet-state">
            {t(state.connected ? "internet.connected" : "internet.connecting")}
          </p>
          <section className="space-y-3">
            <h2 className="text-lg font-medium">{t("internet.this_device")}</h2>
            <p className="text-sm text-muted-foreground">{t("internet.this_help")}</p>
            <Button disabled={busy || !state.connected} onClick={() => void connect()} data-testid="internet-connect">{t("internet.connect")}</Button>
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-medium">{t("internet.other_device")}</h2>
            <p className="text-sm text-muted-foreground">{t("internet.other_help")}</p>
          </section>
          <Button variant="outline" disabled={busy} onClick={() => void turn(false)} data-testid="internet-off">{t("internet.turn_off")}</Button>
        </>
      )}
    </div>
  );
}
