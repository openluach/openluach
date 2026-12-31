import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const LENGTH = 6;

/** On tape une fois le code affiché sur la télé ; ce navigateur est ensuite reconnu. */
export function PairForm() {
  const { t } = useTranslation();
  const { pair } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await pair(code);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? t("errors.unknown"));
      setCode("");
    }
  }

  return (
    <>
      <ol className="list-decimal ps-5 mb-4 space-y-1 text-sm text-muted-foreground">
        <li>{t("pair.step_remote")}</li>
        <li>{t("pair.step_menu")}</li>
        <li>{t("pair.step_type")}</li>
      </ol>
      <form onSubmit={onSubmit} className="space-y-4" data-testid="pair-form">
        <div className="space-y-2">
          <Label htmlFor="pair-code">{t("pair.code")}</Label>
          <Input
            id="pair-code"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, LENGTH))}
            className="h-16 text-center text-3xl md:text-3xl font-semibold tracking-[0.3em]"
            data-testid="pair-code"
          />
        </div>
        {error && <p className="text-sm text-destructive" role="alert" data-testid="pair-error">{error}</p>}
        <Button type="submit" className="w-full" disabled={submitting || code.length !== LENGTH} data-testid="pair-submit">
          {submitting ? t("app.loading") : t("pair.submit")}
        </Button>
      </form>
    </>
  );
}
