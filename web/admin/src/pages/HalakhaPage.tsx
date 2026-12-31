import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useHalakha, type Halakha } from "@/features/halakha/useHalakha";
import { HalakhaTable } from "@/features/halakha/HalakhaTable";
import { HalakhaForm } from "@/features/halakha/HalakhaForm";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: Halakha };

export default function HalakhaPage() {
  const { t } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useHalakha();
  const [mode, setMode] = useState<Mode>({ kind: "closed" });

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="halakha-title">{t("halakha.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="halakha-new-btn">{t("halakha.new")}</Button>
      </div>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!loading && !error && (
        <HalakhaTable items={items} onEdit={(a) => setMode({ kind: "edit", item: a })} onDelete={remove} />
      )}
      <HalakhaForm
        key={mode.kind === "edit" ? mode.item.id : mode.kind}
        open={mode.kind !== "closed"}
        initial={mode.kind === "edit" ? mode.item : null}
        onClose={() => setMode({ kind: "closed" })}
        onSubmit={async (input) => {
          if (mode.kind === "edit") await update(mode.item.id, input);
          else await create(input);
        }}
      />
    </div>
  );
}
