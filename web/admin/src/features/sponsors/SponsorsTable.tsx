import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatCivil } from "@/lib/dates";
import { hebrewKeyLabel } from "@/lib/hebrew";
import type { Sponsor } from "./useSponsors";

interface Props {
  items: Sponsor[];
  onEdit: (row: Sponsor) => void;
  onDelete: (id: number) => Promise<void>;
}

export function SponsorsTable({ items, onEdit, onDelete }: Props) {
  const { t, i18n } = useTranslation();
  const when = (r: Sponsor) =>
    r.valid_date_civil ? formatCivil(r.valid_date_civil, i18n.language)
      : r.valid_date_hebrew ? hebrewKeyLabel(r.valid_date_hebrew, t, i18n.resolvedLanguage ?? "fr")
      : t("hebrew_date.always");
  const [confirmId, setConfirmId] = useState<number | null>(null);

  return (
    <>
      <DataTable
        items={items}
        testIdPrefix="sponsors"
        emptyLabel={t("sponsors.empty")}
        onEdit={onEdit}
        onDelete={(id) => setConfirmId(id)}
        columns={[
          { key: "label", header: t("sponsors.fields.sponsor_label"), cell: (r) => r.sponsor_label },
          { key: "dedication", header: t("sponsors.fields.dedication_md"), cell: (r) => r.dedication_md?.slice(0, 50) || "—" },
          { key: "when", header: t("hebrew_date.when"), cell: when },
        ]}
      />
      <ConfirmDialog
        open={confirmId !== null}
        message={t("sponsors.confirm_delete")}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => { if (confirmId !== null) { await onDelete(confirmId); setConfirmId(null); } }}
        confirmLabel={t("sponsors.delete")}
        cancelLabel={t("sponsors.cancel")}
        testIdPrefix="sponsors-confirm"
      />
    </>
  );
}
