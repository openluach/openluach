import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatCivil } from "@/lib/dates";
import { hebrewKeyLabel } from "@/lib/hebrew";
import { recurrenceLabel } from "./RecurrenceSelect";
import type { Halakha } from "./useHalakha";

interface Props {
  items: Halakha[];
  onEdit: (row: Halakha) => void;
  onDelete: (id: number) => Promise<void>;
}

export function HalakhaTable({ items, onEdit, onDelete }: Props) {
  const { t, i18n } = useTranslation();
  const when = (r: Halakha) =>
    r.for_date_civil ? formatCivil(r.for_date_civil, i18n.language)
      : r.for_date_hebrew ? hebrewKeyLabel(r.for_date_hebrew, t, i18n.resolvedLanguage ?? "fr")
      : r.recurrence_rule ? recurrenceLabel(r.recurrence_rule, t)
      : t("hebrew_date.always");
  const [confirmId, setConfirmId] = useState<number | null>(null);

  return (
    <>
      <DataTable
        items={items}
        testIdPrefix="halakha"
        emptyLabel={t("halakha.empty")}
        onEdit={onEdit}
        onDelete={(id) => setConfirmId(id)}
        columns={[
          { key: "text", header: t("halakha.fields.text_md"), cell: (r) => r.text_md.slice(0, 60) + (r.text_md.length > 60 ? "…" : "") },
          { key: "lang", header: t("halakha.fields.language"), cell: (r) => r.language },
          { key: "source", header: t("halakha.fields.source_label"), cell: (r) => r.source_label },
          { key: "when", header: t("halakha.fields.when"), cell: when },
        ]}
      />
      <ConfirmDialog
        open={confirmId !== null}
        message={t("halakha.confirm_delete")}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => { if (confirmId !== null) { await onDelete(confirmId); setConfirmId(null); } }}
        confirmLabel={t("halakha.delete")}
        cancelLabel={t("halakha.cancel")}
        testIdPrefix="halakha-confirm"
      />
    </>
  );
}
