import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BoxImage } from "@/components/BoxImage";
import { cn } from "@/lib/utils";
import { useBoardZone } from "@/lib/site";
import { ZoneNote } from "@/components/ZoneNote";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { detailsOf, periodLabel, stateOf, type State } from "./period";
import type { Announcement } from "./useAnnouncements";

interface Props {
  items: Announcement[];
  emptyLabel: string;
  onEdit: (a: Announcement) => void;
  onCopy: (a: Announcement) => void;
  onDelete: (id: number) => Promise<void>;
}

export function AnnouncementsTable({ items, emptyLabel, onEdit, onCopy, onDelete }: Props) {
  const { t, i18n } = useTranslation();
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const zone = useBoardZone();
  const lang = i18n.resolvedLanguage ?? "fr";

  return (
    <>
      {items.length > 0 && <ZoneNote zone={zone} />}
      <DataTable
        items={items}
        testIdPrefix="ann"
        emptyTestId="empty"
        emptyLabel={emptyLabel}
        onEdit={onEdit}
        onDelete={setConfirmId}
        actions={(a) => <Button variant="outline" size="sm" onClick={() => onCopy(a)} data-testid={`ann-copy-${a.id}`}>{t("announcements.copy")}</Button>}
        columns={[
          {
            key: "title", header: t("announcements.fields.title"),
            cell: (a) => [
              a.image_media_id != null && <BoxImage key="image" id={a.image_media_id} alt="" loading="lazy" className="inline-block h-12 w-16 me-2 rounded border bg-muted object-cover align-middle" data-testid={`ann-thumb-${a.id}`} />,
              a.title,
            ],
          },
          { key: "state", header: t("announcements.state"), cell: (a) => <StateBadge id={a.id} state={stateOf(a, Date.now(), zone)} /> },
          {
            key: "period", header: t("hebrew_date.when"),
            cell: (a) => (
              <>
                <span className="block">{periodLabel(a, t, lang, zone)}</span>
                {detailsOf(a, t).map((text) => <span key={text} className="block text-xs text-muted-foreground">{text}</span>)}
              </>
            ),
          },
          { key: "priority", header: t("announcements.fields.priority"), cell: (a) => t(`announcements.priorities.${a.priority}`) },
        ]}
      />
      <ConfirmDialog
        open={confirmId !== null}
        message={t("announcements.confirm_delete")}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => { if (confirmId !== null) { await onDelete(confirmId); setConfirmId(null); } }}
        confirmLabel={t("announcements.delete")}
        cancelLabel={t("announcements.cancel")}
        testIdPrefix="ann-confirm"
      />
    </>
  );
}

const COLORS: Record<State, string> = {
  current: "bg-green-100 text-green-900", upcoming: "bg-blue-100 text-blue-900", past: "bg-muted text-muted-foreground", draft: "bg-amber-100 text-amber-900",
};

function StateBadge({ id, state }: { id: number; state: State }) {
  const { t } = useTranslation();
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", COLORS[state])} data-testid={`ann-state-${id}`}>{t(`announcements.states.${state}`)}</span>;
}
