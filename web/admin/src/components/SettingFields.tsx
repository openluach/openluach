import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { validMinutes, type Range } from "@/lib/minutes";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Une case à cocher, avec une explication facultative. Toute la ligne se touche. */
export function CheckField({ id, checked, onChange, label, help }: { id: string; checked: boolean; onChange: (on: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex items-start gap-3 py-1.5 text-sm cursor-pointer">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={id} />
      <span className="min-w-0">{label}{help && <span className="block text-muted-foreground">{help}</span>}</span>
    </label>
  );
}

/** Un nombre de minutes, avec ses bornes. Il reste du texte tant qu'on tape. */
export function MinutesField({ id, label, value, range, onChange }: { id: string; label: string; value: string; range: Range; onChange: (text: string) => void }) {
  const { t } = useTranslation();
  const [min, max] = range;
  const ok = validMinutes(value, range);
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} step={1} required value={value} aria-invalid={!ok || undefined}
        className={cn(!ok && "border-destructive")} onChange={(e) => onChange(e.target.value)} data-testid={id} />
      <p className={cn("text-xs", ok ? "text-muted-foreground" : "text-destructive")}>{t("countdowns.range", { min, max })}</p>
    </div>
  );
}
