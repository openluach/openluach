import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { formatGap, useBoxClock, useNow } from "@/lib/clock";
import { useBoardZone } from "@/lib/site";

/** Prévient, sur toutes les pages, que le tableau et le téléphone n'ont pas la même heure. */
export function ClockWarning() {
  const { t } = useTranslation();
  const clock = useBoxClock();
  const setting = clock?.setting ?? false;
  const box = useRef<HTMLDivElement>(null);
  const wasSetting = useRef(false);

  // Le bouton disparaît une fois l'heure réglée : le focus reste ici au lieu de repartir en haut de la page.
  useEffect(() => {
    if (wasSetting.current && !setting && document.activeElement === document.body) box.current?.focus();
    wasSetting.current = setting;
  }, [setting]);

  if (!clock) return null;
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <p role="status">{clock.done && <span className="block border-b border-green-300 bg-green-50 px-4 py-2 text-sm text-green-900" data-testid="clock-done">{t("clock.done")}</span>}</p>
      {clock.noticeable && <Warning clock={clock} />}
    </div>
  );
}

function Warning({ clock }: { clock: NonNullable<ReturnType<typeof useBoxClock>> }) {
  const { t, i18n } = useTranslation();
  const { phoneAllowed, setting, error, setFromPhone } = clock;
  const gap = clock.gap ?? 0;
  return (
    <section className="border-b border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-950 space-y-2" data-testid="clock-warning">
      <p className="font-medium" role="alert">{t(gap < 0 ? "clock.late" : "clock.early", { gap: formatGap(gap, i18n.resolvedLanguage ?? "fr") })}</p>
      <BothTimes gap={gap} />
      <p>{t(phoneAllowed ? "clock.check_phone" : "clock.internet")}</p>
      {error && <p className="text-destructive" role="alert" data-testid="clock-error">{error}</p>}
      {phoneAllowed && (
        <Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal" disabled={setting} onClick={() => void setFromPhone()} data-testid="clock-set">
          {setting ? t("app.loading") : t("clock.set")}
        </Button>
      )}
    </section>
  );
}

function BothTimes({ gap }: { gap: number }) {
  const { t, i18n } = useTranslation();
  const zone = useBoardZone();
  const phone = useNow();
  const show = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString(i18n.resolvedLanguage, { ...options, timeZone: zone });
  const day = (at: number) => show(at, { dateStyle: "medium" });
  // Le jour n'est utile que s'il n'est pas le même.
  const sameDay = day(phone) === day(phone + gap);
  const time = (at: number) => show(at, sameDay ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" });
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1">
      <div className="flex gap-1"><dt>{t("clock.board")} :</dt><dd className="font-medium" data-testid="clock-board">{time(phone + gap)}</dd></div>
      <div className="flex gap-1"><dt>{t("clock.phone")} :</dt><dd className="font-medium" data-testid="clock-phone">{time(phone)}</dd></div>
    </dl>
  );
}
