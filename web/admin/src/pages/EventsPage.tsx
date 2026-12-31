import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useEvents, type Event } from "@/features/events/useEvents";
import { EventsTable } from "@/features/events/EventsTable";
import { EventForm } from "@/features/events/EventForm";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: Event };

export default function EventsPage() {
  const { t } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useEvents();
  const [mode, setMode] = useState<Mode>({ kind: "closed" });

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="events-title">{t("events.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="events-new-btn">{t("events.new")}</Button>
      </div>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!loading && !error && (
        <EventsTable items={items} onEdit={(a) => setMode({ kind: "edit", item: a })} onDelete={remove} />
      )}
      <EventForm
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
