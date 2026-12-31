import { useEffect, useRef } from "react";
import { onSessionOpened } from "@/lib/api";

/** Charge des données à l'ouverture, puis de nouveau après une reconnexion. */
export function useReload(load: () => unknown) {
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    void latest.current();
    return onSessionOpened(() => { void latest.current(); });
  }, []);
}
