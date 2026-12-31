import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatCivil } from "@/lib/dates";
import { hebrewKeyLabel } from "@/lib/hebrew";
import type { Event } from "./useEvents";

interface Props {
  items: Event[];
  onEdit: (row: Event) => void;
  onDelete: (id: number) => Promise<void>;
}

export function EventsTable({ items, onEdit, onDelete }: Props) {
  const { t, i18n } = useTranslation();
  const [confirmId, setConfirmId] = useState<number | null>(null);

  return (
    <>
      <DataTable
        items={items}
        testIdPrefix="events"
        emptyLabel={t("events.empty")}
        onEdit={onEdit}
        onDelete={(id) => setConfirmId(id)}
        columns={[
          { key: "title", header: t("events.fields.title"), cell: (r) => r.title },
          { key: "date", header: t("events.fields.at_civil_date"), cell: (r) => r.at_civil_date ? formatCivil(r.at_civil_date, i18n.language) : r.at_hebrew_date ? hebrewKeyLabel(r.at_hebrew_date, t, i18n.resolvedLanguage ?? "fr") : "—" },
          { key: "time", header: t("events.fields.at_time"), cell: (r) => r.at_time ?? "—" },
          { key: "location", header: t("events.fields.location_label"), cell: (r) => r.location_label || "—" },
        ]}
      />
      <ConfirmDialog
        open={confirmId !== null}
        message={t("events.confirm_delete")}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => { if (confirmId !== null) { await onDelete(confirmId); setConfirmId(null); } }}
        confirmLabel={t("events.delete")}
        cancelLabel={t("events.cancel")}
        testIdPrefix="events-confirm"
      />
    </>
  );
}
