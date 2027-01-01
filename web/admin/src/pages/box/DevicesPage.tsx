import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/LoadError";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useDevices, type Device } from "@/features/devices/useDevices";

export default function DevicesPage() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const { items, loading, error, refresh, revoke } = useDevices();
  const [confirm, setConfirm] = useState<Device | null>(null);
  const fmt = (s: string) => new Date(s).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="p-4 md:p-8 space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold" data-testid="devices-title">{t("devices.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("devices.intro")}</p>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      <ul className="space-y-3">
        {items.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" data-testid={`device-${d.id}`}>
            <div className="min-w-0 text-sm">
              <div className="font-medium [overflow-wrap:anywhere]">
                <bdi>{d.label}</bdi>{d.current && <span className="ms-2 rounded bg-muted px-2 py-0.5 text-xs">{t("devices.current")}</span>}
                {d.remote && <span className="ms-2 rounded bg-muted px-2 py-0.5 text-xs">{t("devices.remote")}</span>}
              </div>
              <div className="text-muted-foreground">{t("devices.paired", { date: fmt(d.created_at) })}</div>
              <div className="text-muted-foreground">{t("devices.last_seen", { date: fmt(d.last_seen_at) })}</div>
            </div>
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setConfirm(d)} data-testid={`device-revoke-${d.id}`}>
              {t("devices.revoke")}
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={confirm !== null}
        message={t(confirm?.current ? "devices.confirm_current" : "devices.confirm", { label: confirm?.label ?? "" })}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          await revoke(confirm.id);
          setConfirm(null);
          if (confirm.current) await auth.refresh(); // la session vient de tomber : retour au code
          else await refresh();
        }}
        confirmLabel={t("devices.revoke")}
        cancelLabel={t("common.cancel")}
        testIdPrefix="device-confirm"
      />
    </div>
  );
}
