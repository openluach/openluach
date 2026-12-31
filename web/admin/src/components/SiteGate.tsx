import { Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSite } from "@/lib/site";
import { LoadError } from "@/components/LoadError";

/** Les pages de la box attendent ses réglages : fuseau et langue servent dans les formulaires. */
export function SiteGate() {
  const { t } = useTranslation();
  const { site, error, reload } = useSite();
  if (site) return <Outlet />;
  return <div className="p-4 md:p-8">{error ? <LoadError message={error} onRetry={() => void reload()} /> : t("app.loading")}</div>;
}
