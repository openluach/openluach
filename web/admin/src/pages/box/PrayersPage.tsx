import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { formatCivil } from "@/lib/dates";
import { hebrewRangeLabel } from "@/lib/hebrew";
import { messageOf } from "@/lib/errors";
import { useBoardPlaces } from "@/lib/site";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/LoadError";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { PrayerForm } from "@/features/prayers/PrayerForm";
import { DAY_CODES, dayName, isSpecial, SHABBAT } from "@/features/prayers/dayTypes";
import { heldOnEve, timeLabel } from "@/features/prayers/draft";
import { usePrayers, type Prayer } from "@/features/prayers/usePrayers";

type Mode = { kind: "closed" } | { kind: "create" } | { kind: "edit"; item: Prayer };

/** Pour chercher sans se soucier des majuscules, accents, points-voyelles et guillemets. */
const plain = (text: string) => text.normalize("NFD").replace(/[\p{M}"'״׳]/gu, "").toLowerCase();

/** Les offices, ou les cours : la box les garde dans une même liste. */
export default function PrayersPage({ classes = false }: { classes?: boolean }) {
  const texts = classes ? "classes" : "prayers";
  const { t } = useTranslation();
  const { items: all, loading, error, create, update, remove, reorder, refresh } = usePrayers();
  const places = useBoardPlaces("classes");
  const [mode, setMode] = useState<Mode>({ kind: "closed" });
  const [confirm, setConfirm] = useState<Prayer | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  const items = all.filter((p) => p.is_class === classes);
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const known = DAY_CODES.filter((c) => items.some((p) => p.day_code === c));
  const unknown = [...new Set(items.map((p) => p.day_code))].filter((c) => !DAY_CODES.includes(c)).sort((a, b) => a - b);
  const groups = [...known, ...unknown].map((code) => ({ code, rows: sorted.filter((p) => p.day_code === code) }));

  const [day, setDay] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const shownDay = groups.some((g) => g.code === day) ? day : null;
  const wanted = plain(search.trim());
  const matches = (p: Prayer) => plain(`${p.service} ${p.teacher ?? ""} ${p.description ?? ""}`).includes(wanted);
  const shown = groups.filter((g) => (shownDay === null || g.code === shownDay) && g.rows.some(matches));

  /** Échange deux voisins à l'écran. La box veut tous les ids, offices et cours : les autres gardent leur place. */
  async function move(a: Prayer, b: Prayer) {
    const ids = [...all].sort((x, y) => x.sort_order - y.sort_order || x.id - y.id)
      .map((p) => (p.id === a.id ? b.id : p.id === b.id ? a.id : p.id));
    setMoving(true);
    setMoveError(null);
    try {
      await reorder(ids);
    } catch (e) {
      setMoveError(messageOf(e));
      await refresh(); // la liste a pu changer ailleurs
    } finally {
      setMoving(false);
    }
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold" data-testid="prayers-title">{t(`${texts}.title`)}</h1>
        <Button onClick={() => setMode({ kind: "create" })} data-testid="prayers-new-btn">{t(`${texts}.new`)}</Button>
      </div>
      {classes && places && !places.rotation && !places.panel && (
        <p className="text-sm text-amber-700" role="status" data-testid="classes-unseen">
          {t("classes.unseen")} <Link to="/admin/layout" className="underline">{t("nav.layout")}</Link>
        </p>
      )}
      {loading && items.length === 0 && <p>{t("app.loading")}</p>}
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {moveError && <p className="text-destructive" role="alert" data-testid="move-error">{moveError}</p>}
      {!loading && !error && items.length === 0 && <p className="text-muted-foreground" data-testid="prayers-empty">{t(`${texts}.empty`)}</p>}
      {items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NativeSelect value={shownDay ?? ""} onChange={(e) => setDay(e.target.value === "" ? null : Number(e.target.value))} aria-label={t("prayers.filter")} data-testid="prayers-day">
            <option value="">{t("prayers.filter_all")}</option>
            {groups.map((g) => <option key={g.code} value={g.code}>{dayName(g.code, t)}</option>)}
          </NativeSelect>
          <Input type="search" dir="auto" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t(`${texts}.search`)} aria-label={t(`${texts}.search`)} data-testid="prayers-search" />
        </div>
      )}
      {wanted && shown.length === 0 && <p className="text-sm text-muted-foreground" role="status">{t(`${texts}.no_match`)}</p>}
      {wanted && shown.some((g) => !isSpecial(g.code)) && <p className="text-sm text-muted-foreground">{t("prayers.move_hint")}</p>}
      {shown.map((group) => (
        <section key={group.code} className="space-y-2" data-testid={`prayers-${group.code}`}>
          <h2 className="text-lg font-medium">{dayName(group.code, t)}</h2>
          {isSpecial(group.code) && <p className="text-sm text-muted-foreground">{t("prayers.special_order")}</p>}
          <ul className="rounded-md border divide-y">
            {group.rows.map((p, i) => matches(p) && (
              <li key={p.id} className="p-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid={`prayer-${p.id}`}>
                {!wanted && !isSpecial(group.code) && <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" disabled={i === 0 || moving} onClick={() => void move(p, group.rows[i - 1])} aria-label={t("prayers.move_up")} data-testid={`prayer-up-${p.id}`}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" disabled={i === group.rows.length - 1 || moving} onClick={() => void move(p, group.rows[i + 1])} aria-label={t("prayers.move_down")} data-testid={`prayer-down-${p.id}`}><ArrowDown className="h-4 w-4" /></Button>
                </div>}
                <PrayerSummary prayer={p} />
                <div className="flex gap-2 ms-auto">
                  <Button variant="outline" size="sm" onClick={() => setMode({ kind: "edit", item: p })} data-testid={`prayer-edit-${p.id}`}>{t("common.edit")}</Button>
                  <Button variant="outline" size="sm" className="text-destructive" onClick={() => setConfirm(p)} data-testid={`prayer-delete-${p.id}`}>{t("common.delete")}</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <PrayerForm
        key={mode.kind === "edit" ? mode.item.id : mode.kind}
        open={mode.kind !== "closed"}
        initial={mode.kind === "edit" ? mode.item : null}
        dayCode={shownDay ?? undefined}
        isClass={classes}
        onClose={() => setMode({ kind: "closed" })}
        onSubmit={async (input) => {
          if (mode.kind === "edit") await update(mode.item.id, input);
          else await create(input);
          // Ce qu'on vient d'enregistrer doit rester visible.
          setSearch("");
          if (day !== null && day !== input.day_code) setDay(null);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        message={t("prayers.confirm_delete", { name: confirm?.service ?? "" })}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { if (confirm) { await remove(confirm.id); setConfirm(null); } }}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        testIdPrefix="prayer-confirm"
      />
    </div>
  );
}

function PrayerSummary({ prayer: p }: { prayer: Prayer }) {
  const { t, i18n } = useTranslation();
  const onEve = heldOnEve(p);
  const relative = p.minyanim.some((m) => m.kind === "relative");
  const notes = [
    p.hidden && t("prayers.summary.hidden"),
    onEve && t(p.day_code === SHABBAT ? "prayers.summary.eve_shabbat" : "prayers.summary.eve"),
    relative && p.rounding !== "none" && t(`prayers.roundings.${p.rounding}`),
    relative && p.reference_day != null && t("prayers.summary.reference", { day: t(`weekdays.${p.reference_day}`) }),
    relative && p.reference_week && t(`prayers.reference_${p.reference_week}`),
    p.valid_from && t("prayers.summary.from", { date: formatCivil(p.valid_from, i18n.language) }),
    p.valid_to && t("prayers.summary.to", { date: formatCivil(p.valid_to, i18n.language) }),
    p.hebrew_from && p.hebrew_to && hebrewRangeLabel(p.hebrew_from, p.hebrew_to, t, i18n.resolvedLanguage ?? "fr"),
    p.rosh_chodesh_only && t("prayers.fields.rosh_chodesh_only"),
    p.period && t(`prayers.periods.${p.period}`),
    p.weekdays?.length && p.weekdays.map((d) => t(`weekdays.${d}`)).join(", "),
    p.length_min && t("prayers.summary.length", { min: p.length_min }),
    p.days_before && t("prayers.summary.days_before", { count: p.days_before }),
  ].filter(Boolean);
  return (
    <div className={cn("min-w-0 flex-1 basis-40 text-sm", p.hidden && "opacity-60")}>
      <div className="font-medium text-base [overflow-wrap:anywhere]"><bdi>{p.service}</bdi></div>
      <div>{p.minyanim.map((m, i) => <span key={i}>{i > 0 && " · "}<bdi>{timeLabel(m, p.day_code, onEve, t)}</bdi></span>)}</div>
      {p.teacher && <div className="[overflow-wrap:anywhere]"><bdi>{p.teacher}</bdi></div>}
      {p.description && <div className="text-muted-foreground [overflow-wrap:anywhere]"><bdi>{p.description}</bdi></div>}
      {notes.length > 0 && <div className="text-xs text-muted-foreground">{notes.join(" · ")}</div>}
    </div>
  );
}
