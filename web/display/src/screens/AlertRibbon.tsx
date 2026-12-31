import type { Alert } from "@/core/types";
import { ScreenSlot } from "@/slots/ScreenSlot";

function Ribbon({ items, index }: { items: Alert[]; index: number }) {
  const alert = items[index % items.length];
  return <div className={`alert-ribbon ${alert.style}`} data-testid="alert-ribbon"><span>{alert.message}</span></div>;
}

/** Alertes non critiques : un bandeau qui laisse le reste du tableau lisible. */
export function AlertRibbon({ items }: { items: Alert[] }) {
  if (items.length === 0) return null;
  return <div className="alert-slot"><ScreenSlot items={items} intervalMs={8000} Component={Ribbon} /></div>;
}
