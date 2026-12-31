import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/** Compte les caractères et prévient, sans bloquer, quand le texte risque de déborder de l'écran. */
export function TextCounter({ text, max, testId }: { text: string; max: number; testId: string }) {
  const { t } = useTranslation();
  const over = text.length > max;
  return (
    <p className={cn("text-xs", over ? "text-amber-700 font-medium" : "text-muted-foreground")} role={over ? "status" : undefined} data-testid={testId}>
      <bdi dir="ltr">{text.length} / {max}</bdi>{over && ` · ${t("common.too_long")}`}
    </p>
  );
}

/** Au-delà, une annonce, une halakha, un événement ou un sponsor devient trop petit à lire de loin. */
export const LONG_TEXT = 600;
/** Une alerte non critique tient sur une seule ligne. */
export const ALERT_LINE = 80;
