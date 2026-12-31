import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatCivil } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadError } from "@/components/LoadError";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable } from "@/components/DataTable";
import { HazkaraForm } from "@/features/hazkarot/HazkaraForm";
import { useHazkarot, type Hazkara } from "@/features/hazkarot/useHazkarot";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: Hazkara };

export default function HazkarotPage() {
  const { t, i18n } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useHazkarot();
  const [mode, setMode] = useState<Mode>({ kind: "closed" });
  const [confirm, setConfirm] = useState<Hazkara | null>(null);
  const [query, setQuery] = useState("");

  const needle = query.trim().toLocaleLowerCase();
  const rows = items
    .filter((h) => `${h.name} ${h.parents}`.toLocaleLowerCase().includes(needle))
    .sort((a, b) => a.next_date.localeCompare(b.next_date) || a.name.localeCompare(b.name));

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="hazkarot-title">{t("hazkarot.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="hazkarot-new-btn">{t("hazkarot.new")}</Button>
      </div>
      <Input type="search" dir="auto" className="max-w-sm" value={query} onChange={(e) => setQuery(e.target.value)}
        placeholder={t("hazkarot.search")} aria-label={t("hazkarot.search")} data-testid="hazkarot-search" />
      {loading && items.length === 0 && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {(!loading || items.length > 0) && !error && (
        <DataTable
          items={rows}
          testIdPrefix="hazkarot"
          emptyLabel={t(needle ? "hazkarot.no_match" : "hazkarot.empty")}
          onEdit={(item) => setMode({ kind: "edit", item })}
          onDelete={(id) => setConfirm(items.find((h) => h.id === id) ?? null)}
          columns={[
            { key: "name", header: t("hazkarot.fields.name"), cell: (h) => h.name },
            { key: "parents", header: t("hazkarot.fields.parents"), cell: (h) => h.parents || "—" },
            { key: "death", header: t("hazkarot.fields.death"), cell: (h) => h.hebrew_label },
            { key: "next", header: t("hazkarot.fields.next"), cell: (h) => formatCivil(h.next_date, i18n.language) },
          ]}
        />
      )}
      <HazkaraForm
        key={mode.kind === "edit" ? mode.item.id : mode.kind}
        open={mode.kind !== "closed"}
        initial={mode.kind === "edit" ? mode.item : null}
        onClose={() => setMode({ kind: "closed" })}
        onSubmit={async (input) => {
          if (mode.kind === "edit") await update(mode.item.id, input);
          else await create(input);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        message={t("hazkarot.confirm_delete", { name: confirm?.name ?? "" })}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { if (confirm) { await remove(confirm.id); setConfirm(null); } }}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        testIdPrefix="hazkarot-confirm"
      />
    </div>
  );
}
