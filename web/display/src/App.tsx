import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayData } from "@/core/useDisplayData";
import { applyNamedTheme } from "@/core/themes";
import { DisplayViewport } from "@/core/DisplayViewport";
import { pickTemplate } from "@/templates/registry";
import { ShabbatView } from "@/shabbat/ShabbatView";
import { PreShabbatBanner } from "@/shabbat/PreShabbatBanner";

function DisplayPage({ orientation }: { orientation: "horizontal" | "vertical" }) {
  const { config, data, error } = useDisplayData({ wsURL: `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/display/stream` });
  const { i18n } = useTranslation();

  useEffect(() => {
    if (config?.primary_language && i18n.language !== config.primary_language) {
      void i18n.changeLanguage(config.primary_language);
    }
  }, [config?.primary_language, i18n]);

  useEffect(() => {
    applyNamedTheme(config?.theme);
  }, [config?.theme]);

  const TemplateComp = useMemo(() => {
    if (!config) return null;
    const id = orientation === "horizontal" ? config.active_template_h : config.active_template_v;
    return pickTemplate(id, orientation);
  }, [config, orientation]);

  const dir = i18n.dir() === "rtl" ? "rtl" : "ltr";

  if (error && !data) {
    return <DisplayViewport orientation={orientation} dir={dir}><div className="text-white p-8" data-testid="display-error">{error}</div></DisplayViewport>;
  }
  if (!config || !data || !TemplateComp) {
    return <DisplayViewport orientation={orientation} dir={dir}><div className="text-white p-8" data-testid="display-loading">…</div></DisplayViewport>;
  }
  const isPre = data.shabbat_state === "pre";

  if (data.shabbat_state === "active" && config.shabbat_mode === "static_frozen") {
    return (
      <DisplayViewport orientation={orientation} dir={dir}>
        <ShabbatView
          tz={config.timezone}
          occasion={data.holy_window?.occasion}
          greeting={data.holy_window?.greeting}
          endLabel={data.holy_window?.end_label}
          parasha={data.holy_window?.title ?? data.calendar.parasha}
          candleLighting={data.zmanim.candle_lighting ?? ""}
          havdalah={data.holy_window?.ends_at ?? data.zmanim.tset_72 ?? ""}
        />
      </DisplayViewport>
    );
  }

  return (
    <DisplayViewport orientation={orientation} dir={dir}>
      {isPre && data.zmanim.candle_lighting && (
        <PreShabbatBanner candleLighting={data.zmanim.candle_lighting} />
      )}
      <TemplateComp data={data} config={config} />
    </DisplayViewport>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/display/h" element={<DisplayPage orientation="horizontal" />} />
        <Route path="/display/v" element={<DisplayPage orientation="vertical" />} />
        <Route path="*" element={<Navigate to="/display/h" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
