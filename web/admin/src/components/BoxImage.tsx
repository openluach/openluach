import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { send } from "@/lib/api";
import { mediaUrl } from "@/lib/media";
import { REMOTE } from "@/lib/remote";

type Props = { id: number } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "id">;

/** Une image gardée par la box. De loin, le navigateur ne peut pas la demander lui-même : elle passe par le relais. */
export function BoxImage({ id, ...rest }: Props) {
  const url = useRemoteImage(REMOTE ? id : null);
  return <img src={REMOTE ? url : mediaUrl(id)} {...rest} />;
}

function useRemoteImage(id: number | null): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    setUrl(undefined);
    if (id === null) return;
    let gone = false;
    send(new Request(new URL(mediaUrl(id), window.location.origin))).then(async (response) => {
      if (!response.ok) return;
      const reader = new FileReader();
      reader.onload = () => { if (!gone) setUrl(reader.result as string); };
      reader.readAsDataURL(await response.blob());
    }).catch(() => undefined); // sans image, la page reste utilisable
    return () => { gone = true; };
  }, [id]);
  return url;
}
