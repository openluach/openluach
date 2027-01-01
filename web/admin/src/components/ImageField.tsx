import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { BoxImage } from "@/components/BoxImage";
import { IMAGE_TYPES, prepareImage, uploadImage } from "@/lib/media";

interface Props {
  /** Numéro de l'image sur le serveur. */
  value: number | null;
  onChange: (id: number | null) => void;
  /** Vrai pendant l'envoi : enregistrer maintenant oublierait l'image. */
  onBusy: (busy: boolean) => void;
  testId: string;
  /** Pour un logo : sans photo à prendre, et l'aperçu sur ce fond, celui du tableau. */
  logo?: { label: string; background?: string };
}

/** Choisir ou prendre une photo. Elle part tout de suite, et l'aperçu montre celle que le serveur a gardée. */
export function ImageField({ value, onChange, onBusy, testId, logo }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  async function pick(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    if (!chosen) return;
    setBusy(true); onBusy(true); setError(null);
    try {
      onChange(await uploadImage(await prepareImage(chosen, logo !== undefined)));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      input.value = ""; // pour pouvoir reprendre le même fichier
      setBusy(false); onBusy(false);
    }
  }

  return (
    <div className="space-y-2" role="group" aria-label={logo?.label ?? t("media.image")}>
      <p className="text-sm font-medium">{logo?.label ?? t("media.image")}</p>
      {value !== null && <BoxImage id={value} alt={t("media.preview")} style={{ background: logo?.background }} className={cn("max-h-56 max-w-full rounded-md border bg-muted object-contain", logo && "max-h-32 p-3")} data-testid={`${testId}-preview`} />}
      <input ref={file} type="file" accept={IMAGE_TYPES} className="hidden" onChange={(e) => void pick(e.currentTarget)} data-testid={`${testId}-file`} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.currentTarget)} data-testid={`${testId}-camera`} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => file.current?.click()} data-testid={`${testId}-pick`}>
          <ImagePlus className="h-4 w-4 me-1" />{t(value === null ? "media.choose" : "media.replace")}
        </Button>
        {!logo && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => camera.current?.click()} data-testid={`${testId}-shoot`}>
          <Camera className="h-4 w-4 me-1" />{t("media.camera")}
        </Button>}
        {value !== null && (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => { setError(null); onChange(null); }} data-testid={`${testId}-remove`}>
            <Trash2 className="h-4 w-4 me-1" />{t("media.remove")}
          </Button>
        )}
      </div>
      {busy && <p className="text-sm text-muted-foreground" role="status">{t("media.sending")}</p>}
      {error && <p className="text-sm text-destructive" role="alert" data-testid={`${testId}-error`}>{error}</p>}
    </div>
  );
}
