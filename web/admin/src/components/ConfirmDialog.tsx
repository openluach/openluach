import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/errors";

interface Props {
  open: boolean;
  message: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
  confirmLabel: string;
  cancelLabel: string;
  testIdPrefix: string;
}

export function ConfirmDialog({ open, message, onCancel, onConfirm, confirmLabel, cancelLabel, testIdPrefix }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) setError(null); }, [open]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) onCancel(); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{message}</DialogTitle></DialogHeader>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onCancel} data-testid={`${testIdPrefix}-no`}>{cancelLabel}</Button>
          <Button variant="destructive" disabled={busy} data-testid={`${testIdPrefix}-yes`} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
