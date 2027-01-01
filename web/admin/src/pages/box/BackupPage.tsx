import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { components } from "@openluach/shared";
import { api } from "@/lib/api";
import { ApiError, apiError, messageOf } from "@/lib/errors";
import { useSite } from "@/lib/site";
import { REMOTE } from "@/lib/remote";
import { uploadFile } from "@/lib/upload";
import { useReload } from "@/lib/useReload";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { BackupContents, BackupWarnings, type BackupSummary } from "@/features/backup/BackupContents";

type Received = components["schemas"]["ReceivedBackup"];

/** Autant que la box : inutile d'envoyer pendant des minutes un fichier qu'elle refusera. */
const MAX_BYTES = 220 * 1024 * 1024;

export default function BackupPage() {
  return REMOTE ? <WifiOnly /> : <Backup />;
}

/** La box refuse les sauvegardes de loin : trop lourdes pour le relais, et pleines de noms. */
function WifiOnly() {
  const { t } = useTranslation();
  return (
    <div className="p-4 md:p-8 space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold" data-testid="backup-title">{t("backup.title")}</h1>
      <p className="text-sm text-muted-foreground" data-testid="backup-wifi">{t("remote.no_backup")}</p>
    </div>
  );
}

function Backup() {
  const { t, i18n } = useTranslation();
  const { reload } = useSite();
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef<AbortController | null>(null);
  /** Part envoyée, de 0 à 1 ; null si rien ne part. */
  const [progress, setProgress] = useState<number | null>(null);
  const [received, setReceived] = useState<Received | null>(null);
  const [previous, setPrevious] = useState<BackupSummary | null>(null);
  const [previousError, setPreviousError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"restore" | "undo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ action: "restore" | "undo"; backup: BackupSummary } | null>(null);

  async function loadPrevious() {
    try {
      const { data, error, response } = await api.GET("/api/admin/backup/previous");
      if (error || !data) throw apiError(error, response);
      setPrevious(data.previous);
      setPreviousError(null);
    } catch (e) {
      setPreviousError(messageOf(e));
    }
  }
  useReload(loadPrevious);
  useEffect(() => () => sending.current?.abort(), []);

  async function pick(field: HTMLInputElement) {
    const file = field.files?.[0];
    field.value = ""; // pour pouvoir reprendre le même fichier
    if (!file) return;
    setError(null);
    setDone(null);
    setReceived(null);
    if (file.size > MAX_BYTES) return setError(t("backup.too_large"));
    const abort = new AbortController();
    sending.current = abort;
    setProgress(0);
    try {
      setReceived(await uploadFile<Received>("/api/admin/backup/upload", file, "application/zip", setProgress, abort.signal));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      if (code !== "aborted") setError(code === "too_large" ? t("backup.too_large") : messageOf(e));
    } finally {
      setProgress(null);
    }
  }

  async function replace(action: "restore" | "undo") {
    let used = action === "restore"; // la box ne garde pas un fichier restauré, ni refusé
    setError(null);
    setDone(null);
    try {
      const { data, error, response } = action === "undo"
        ? await api.POST("/api/admin/backup/undo")
        : await api.POST("/api/admin/backup/restore", { body: { id: received!.id } });
      if (error || !data) throw apiError(error, response);
      setDone({ action, backup: data });
    } catch (e) {
      const { code, status } = e instanceof ApiError ? e : { code: "", status: -1 };
      // Sans réponse, le remplacement a peut-être eu lieu : recommencer « revenir » le déferait.
      if (status === 0) setError(t("backup.unsure"));
      else if (action === "restore" && code === "not_found") setError(t("backup.gone"));
      else setError(messageOf(e));
      if (status === 401) used = false; // session perdue : il attend toujours
    }
    if (used) setReceived(null);
    setConfirm(null);
    // Rien de l'ancien contenu ne doit rester à l'écran ; les autres pages relisent le leur en s'ouvrant.
    await Promise.all([reload(true), loadPrevious()]);
  }

  const percent = new Intl.NumberFormat(i18n.language, { style: "percent" }).format(progress ?? 0);
  return (
    <div className="p-4 md:p-8 space-y-8 max-w-3xl">
      <h1 className="text-2xl font-semibold" data-testid="backup-title">{t("backup.title")}</h1>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("backup.save_title")}</h2>
        <p className="text-sm text-muted-foreground">{t("backup.save_help")}</p>
        <p className="text-sm text-amber-700">{t("backup.private")}</p>
        <a className="action" href="/api/admin/backup" download data-testid="backup-download">{t("backup.download")}</a>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("backup.restore_title")}</h2>
        <p className="text-sm text-muted-foreground">{t("backup.restore_help")}</p>
        {/* Pas de filtre : certains téléphones ne reconnaissent pas le fichier et le griseraient. La box vérifie. */}
        <input ref={input} type="file" className="hidden" onChange={(e) => void pick(e.currentTarget)} data-testid="backup-file" />
        <Button type="button" variant="outline" disabled={progress !== null} onClick={() => input.current?.click()} data-testid="backup-pick">{t("backup.pick")}</Button>
        {progress !== null && (
          <div className="space-y-2" data-testid="backup-sending">
            <progress className="block w-full" value={progress < 1 ? progress : undefined} max={1} aria-label={t("backup.sending_label")} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{progress < 1 ? t("backup.sending", { percent }) : t("backup.checking")}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => sending.current?.abort()} data-testid="backup-abort">{t("common.cancel")}</Button>
            </div>
          </div>
        )}
        {error && <p className="text-sm text-destructive" role="alert" data-testid="backup-error">{error}</p>}
        {received && (
          <div className="rounded-md border p-4 space-y-3" role="status" data-testid="backup-received">
            <p className="text-sm">{t("backup.received")}</p>
            <BackupContents backup={received} />
            <BackupWarnings backup={received} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReceived(null)} data-testid="backup-drop">{t("common.cancel")}</Button>
              <Button type="button" variant="destructive" onClick={() => setConfirm("restore")} data-testid="backup-restore">{t("backup.restore")}</Button>
            </div>
          </div>
        )}
        {done && (
          <div className="space-y-3" data-testid="backup-done">
            <p className="text-sm text-green-700" role="status">{t(done.action === "undo" ? "backup.undone" : "backup.restored")}</p>
            <BackupWarnings backup={done.backup} />
          </div>
        )}
      </section>

      {previousError && <LoadError message={previousError} onRetry={() => void loadPrevious()} />}
      {previous && (
        <section className="space-y-3" data-testid="backup-previous">
          <h2 className="text-lg font-medium">{t("backup.previous_title")}</h2>
          <p className="text-sm text-muted-foreground">{t("backup.previous_help")}</p>
          <BackupContents backup={previous} />
          <Button type="button" variant="outline" disabled={progress !== null} onClick={() => setConfirm("undo")} data-testid="backup-undo">{t("backup.undo")}</Button>
        </section>
      )}

      <ConfirmDialog
        open={confirm !== null}
        message={t(confirm === "undo" ? "backup.confirm_undo" : "backup.confirm_restore")}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { if (confirm) await replace(confirm); }}
        confirmLabel={t("backup.replace_all")}
        cancelLabel={t("common.cancel")}
        testIdPrefix="backup-confirm"
      />
    </div>
  );
}
