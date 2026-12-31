import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useAnnouncements, type Announcement } from "@/features/announcements/useAnnouncements";
import { stateOf } from "@/features/announcements/period";
import { useBoardZone } from "@/lib/site";
import { AnnouncementsTable } from "@/features/announcements/AnnouncementsTable";
import { AnnouncementForm } from "@/features/announcements/AnnouncementForm";

type Mode =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "copy"; item: Announcement }
  | { kind: "edit"; item: Announcement };

export default function AnnouncementsPage() {
  const { t } = useTranslation();
  const { items, loading, error, create, update, remove, refresh } = useAnnouncements();
  const zone = useBoardZone();
  const [currentOnly, setCurrentOnly] = useState(false);
  const shown = currentOnly ? items.filter((a) => stateOf(a, Date.now(), zone) === "current") : items;
  const [mode, setMode] = useState<Mode>({ kind: "closed" });

  return (
    <div className="p-4 md:p-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("announcements.title")}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="ann-new-btn">
          {t("announcements.new")}
        </Button>
      </div>
      {loading && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {items.length > 0 && (
        <label className="flex items-center gap-2 text-sm min-h-10">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={currentOnly} onChange={(e) => setCurrentOnly(e.target.checked)} data-testid="ann-current" />
          {t("announcements.current_only")}
        </label>
      )}
      {!loading && !error && (
        <AnnouncementsTable
          items={shown}
          emptyLabel={t(items.length > 0 ? "announcements.none_current" : "announcements.empty")}
          onCopy={(a) => setMode({ kind: "copy", item: a })}
          onEdit={(a) => setMode({ kind: "edit", item: a })}
          onDelete={remove}
        />
      )}
      <AnnouncementForm
        key={"item" in mode ? `${mode.kind}-${mode.item.id}` : mode.kind}
        open={mode.kind !== "closed"}
        initial={"item" in mode ? mode.item : null}
        copy={mode.kind === "copy"}
        onClose={() => setMode({ kind: "closed" })}
        onSubmit={async (input) => {
          if (mode.kind === "edit") {
            await update(mode.item.id, input);
          } else {
            await create(input);
          }
          setCurrentOnly(false); // ce qu'on vient d'enregistrer doit rester visible
        }}
      />
    </div>
  );
}
