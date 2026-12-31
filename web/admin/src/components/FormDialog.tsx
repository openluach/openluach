import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Envoi en cours : fermer maintenant cacherait un échec. */
  busy: boolean;
  children: ReactNode;
}

/** Un formulaire. Toucher à côté ne le ferme jamais : la saisie serait perdue. */
export function FormDialog({ open, title, onClose, busy, children }: Props) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
