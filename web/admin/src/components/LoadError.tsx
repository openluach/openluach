import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** Une lecture qui a échoué, avec de quoi réessayer. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      <p className="text-destructive">{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry} data-testid="retry">{t("common.retry")}</Button>
    </div>
  );
}
