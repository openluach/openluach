import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatInstant } from "@/lib/dates";
import { useBoardZone } from "@/lib/site";
import { ZoneNote } from "@/components/ZoneNote";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { messageOf } from "@/lib/errors";
import type { UrgentAlert } from "./useAlerts";
import { dismissAlert } from "./useAlerts";

interface Props {
  items: UrgentAlert[];
  onEdit: (row: UrgentAlert) => void;
  onDelete: (id: number) => Promise<void>;
  onRefresh: () => void;
}

export function AlertsTable({ items, onEdit, onDelete, onRefresh }: Props) {
  const { t, i18n } = useTranslation();
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [dismissingId, setDismissingId] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);

  const zone = useBoardZone();
  const fmtDate = (s: string) => formatInstant(s, i18n.language, zone);

  async function handleDismiss(id: number) {
    setDismissingId(id);
    setError(null);
    try {
      await dismissAlert(id);
      onRefresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setDismissingId(null);
    }
  }

  return (
    <>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {items.length > 0 && <ZoneNote zone={zone} />}
      <DataTable
        items={items}
        testIdPrefix="alerts"
        emptyLabel={t("alerts.empty")}
        onEdit={onEdit}
        onDelete={(id) => setConfirmId(id)}
        columns={[
          { key: "message", header: t("alerts.fields.message"), cell: (r) => r.message },
          { key: "style", header: t("alerts.fields.style"), cell: (r) => t(`alerts.styles.${r.style}`) },
          { key: "start", header: t("alerts.fields.start_at"), cell: (r) => fmtDate(r.start_at) },
          { key: "expires", header: t("alerts.fields.expires_at"), cell: (r) => fmtDate(r.expires_at) },
          {
            key: "dismissed", header: t("alerts.dismissed"), cell: (r) => r.dismissed_at ? (
              <span className="text-muted-foreground text-xs">{t("alerts.dismissed_at", { date: fmtDate(r.dismissed_at) })}</span>
            ) : (
              <button
                className="px-2 py-1 border rounded text-xs"
                disabled={dismissingId === r.id}
                onClick={() => handleDismiss(r.id)}
                data-testid={`alerts-dismiss-${r.id}`}
              >
                {t("alerts.dismiss")}
              </button>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={confirmId !== null}
        message={t("alerts.confirm_delete")}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => { if (confirmId !== null) { await onDelete(confirmId); setConfirmId(null); } }}
        confirmLabel={t("alerts.delete")}
        cancelLabel={t("alerts.cancel")}
        testIdPrefix="alerts-confirm"
      />
    </>
  );
}
