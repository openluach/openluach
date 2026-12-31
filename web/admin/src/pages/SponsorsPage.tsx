import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useSponsors, type Sponsor } from "@/features/sponsors/useSponsors";
import { SponsorsTable } from "@/features/sponsors/SponsorsTable";
import { SponsorForm } from "@/features/sponsors/SponsorForm";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: Sponsor };

export default function SponsorsPage() {
  const { t } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useSponsors();
  const [mode, setMode] = useState<Mode>({ kind: "closed" });

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="sponsors-title">{t("sponsors.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="sponsors-new-btn">{t("sponsors.new")}</Button>
      </div>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!loading && !error && (
        <SponsorsTable items={items} onEdit={(a) => setMode({ kind: "edit", item: a })} onDelete={remove} />
      )}
      <SponsorForm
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
