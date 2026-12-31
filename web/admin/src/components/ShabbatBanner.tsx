import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";

type ShabbatState = "normal" | "pre" | "active" | "motzaei";

export function ShabbatBanner() {
  const { t } = useTranslation();
  const [state, setState] = useState<ShabbatState>("normal");

  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      try {
        const { data } = await api.GET("/api/admin/shabbat-state");
        if (data && !cancelled) setState(data.state);
      } catch {
        /* ignore */
      }
    };
    void fetchState();
    const id = setInterval(fetchState, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (state !== "active") return null;

  return (
    <div
      data-testid="shabbat-banner"
      className="w-full bg-yellow-100 border-b border-yellow-300 text-yellow-900 px-4 py-2 text-sm text-center"
    >
      {t("admin.shabbat_banner")}
    </div>
  );
}
