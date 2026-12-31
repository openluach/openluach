import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PairForm } from "@/components/PairForm";

/** La session est tombée : on se reconnecte par-dessus la page, qui garde ce qu'on y avait tapé. */
export function SessionLostDialog() {
  const { t } = useTranslation();
  const { sessionLost, leave } = useAuth();
  return (
    <Dialog open={sessionLost}>
      <DialogContent aria-describedby={undefined} className="max-w-sm" data-testid="session-lost"
        onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle>{t("session.lost")}</DialogTitle></DialogHeader>
        <p className="mb-4 text-sm">{t("session.kept")}</p>
        <PairForm />
        <Button variant="ghost" className="w-full mt-2" onClick={leave} data-testid="session-leave">{t("session.leave")}</Button>
      </DialogContent>
    </Dialog>
  );
}
