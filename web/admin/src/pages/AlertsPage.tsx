import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useAlerts, type UrgentAlert } from "@/features/alerts/useAlerts";
import { AlertsTable } from "@/features/alerts/AlertsTable";
import { AlertForm } from "@/features/alerts/AlertForm";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: UrgentAlert };

export default function AlertsPage() {
  const { t } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useAlerts();
  const [mode, setMode] = useState<Mode>({ kind: "closed" });

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="alerts-title">{t("alerts.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="alerts-new-btn">{t("alerts.new")}</Button>
      </div>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!loading && !error && (
        <AlertsTable items={items} onEdit={(a) => setMode({ kind: "edit", item: a })} onDelete={remove} onRefresh={refresh} />
      )}
      <AlertForm
        key={mode.kind === "edit" ? mode.item.id : mode.kind}
        open={mode.kind !== "closed"}
        initial={mode.kind === "edit" ? mode.item : null}
        onClose={() => setMode({ kind: "closed" })}
        onSubmit={async (input) => {
          if (mode.kind === "edit") await update(mode.item.id, input);
          else await create(input);
        }}
      />
    </div>
  );
}
