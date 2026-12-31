import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { apiError, messageOf } from "@/lib/errors";
import { useReload } from "@/lib/useReload";
import { useSite } from "@/lib/site";
import { ClockLine } from "@/components/ClockLine";
import { Button } from "@/components/ui/button";
import { DisplayPreview } from "@/features/templates/DisplayPreview";

/** Ce que l'import de l'ancien tableau n'a pas su reprendre, jusqu'à ce qu'on l'ait lu. */
function ImportReport() {
  const { t } = useTranslation();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useReload(async () => {
    try {
      const { data } = await api.GET("/api/admin/import-report");
      if (data) setWarnings(data.warnings);
    } catch { /* le tableau de bord reste utile sans ce rapport */ }
  });

  async function dismiss() {
    try {
      const { error, response } = await api.DELETE("/api/admin/import-report");
      if (response.status >= 400) throw apiError(error, response);
      setWarnings([]);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  if (warnings.length === 0) return null;
  return (
    <section className="rounded-md border border-yellow-300 bg-yellow-50 text-yellow-950 p-4 space-y-2" data-testid="import-report">
      <h2 className="font-medium">{t("import_report.title")}</h2>
      <p className="text-sm">{t("import_report.intro")}</p>
      <ul className="list-disc ps-5 text-sm space-y-1 max-h-60 overflow-y-auto">
        {warnings.map((w, i) => <li key={i} dir="auto">{w}</li>)}
      </ul>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button variant="outline" size="sm" onClick={() => void dismiss()} data-testid="import-dismiss">{t("import_report.dismiss")}</Button>
    </section>
  );
}

export default function BoxDashboardPage() {
  const { t } = useTranslation();
  const { site } = useSite();
  return (
    <div className="p-4 md:p-8 space-y-6">
      <h1 className="text-2xl font-semibold" data-testid="dashboard-title">{site?.name || t("nav.dashboard")}</h1>
      <ClockLine />
      <ImportReport />
      {site && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">{t("dashboard.on_screen")}</h2>
          <DisplayPreview orientation={site.vertical ? "vertical" : "horizontal"} />
        </section>
      )}
    </div>
  );
}
