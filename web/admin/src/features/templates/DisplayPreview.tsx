import { useTranslation } from "react-i18next";
import { REMOTE } from "@/lib/remote";

/** L'écran de la synagogue en petit. Il se met lui-même à l'échelle de sa fenêtre. */
export function DisplayPreview({ orientation }: { orientation: "horizontal" | "vertical" }) {
  const { t } = useTranslation();
  // L'écran entier, avec ses fonds, serait trop lourd à faire passer par le relais.
  if (REMOTE) return <p className="text-sm text-muted-foreground" data-testid="preview-remote">{t("remote.no_preview")}</p>;
  const horizontal = orientation === "horizontal";
  return (
    <iframe
      src={horizontal ? "/display/h" : "/display/v"}
      title={`preview-${orientation}`}
      data-testid={`preview-${orientation}`}
      tabIndex={-1}
      className={`w-full border rounded-md pointer-events-none ${horizontal ? "aspect-video max-w-[640px]" : "aspect-[9/16] max-w-[360px]"}`}
    />
  );
}
