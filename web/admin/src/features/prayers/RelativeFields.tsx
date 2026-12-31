import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { Anchor } from "./dayTypes";

/** Une heure selon le soleil, telle que le formulaire la montre. */
export interface RelativeDraft {
  anchor: Anchor;
  minutes: string;
  side: "before" | "after";
}

interface Props {
  id: string;
  value: RelativeDraft;
  anchors: { common: Anchor[]; others: Anchor[] };
  label: (anchor: Anchor) => string;
  onChange: (change: Partial<RelativeDraft>) => void;
}

/** Tant de minutes avant ou après un moment du jour. */
export function RelativeFields({ id, value: v, anchors, label, onChange }: Props) {
  const { t } = useTranslation();
  const anchorOption = (a: Anchor) => <option key={a} value={a}>{label(a)}</option>;
  return (
    <div className="grid grid-cols-[1fr_1.4fr] gap-3">
      <div className="space-y-1">
        <Label htmlFor={`${id}-minutes`}>{t("prayers.fields.minutes")}</Label>
        <Input id={`${id}-minutes`} type="number" inputMode="numeric" min={0} max={720} required value={v.minutes} onChange={(e) => onChange({ minutes: e.target.value })} data-testid={`${id}-minutes`} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-side`}>{t("prayers.fields.side")}</Label>
        <NativeSelect id={`${id}-side`} value={v.side} onChange={(e) => onChange({ side: e.target.value as RelativeDraft["side"] })} data-testid={`${id}-side`}>
          <option value="before">{t("prayers.before")}</option>
          <option value="after">{t("prayers.after")}</option>
        </NativeSelect>
      </div>
      <div className="space-y-1 col-span-2">
        <Label htmlFor={`${id}-anchor`}>{t("prayers.fields.anchor")}</Label>
        <NativeSelect id={`${id}-anchor`} value={v.anchor} onChange={(e) => onChange({ anchor: e.target.value as Anchor })} data-testid={`${id}-anchor`}>
          <optgroup label={t("prayers.anchor_common")}>{anchors.common.map(anchorOption)}</optgroup>
          <optgroup label={t("prayers.anchor_others")}>{anchors.others.map(anchorOption)}</optgroup>
        </NativeSelect>
      </div>
    </div>
  );
}
