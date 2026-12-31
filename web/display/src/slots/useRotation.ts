import { useEffect, useRef, useState } from "react";

interface Item { key: string; seconds: number }

/**
 * Passe d'un élément au suivant, chacun avec sa durée. Suit l'élément par sa clé : des données relues
 * en cours de route ne changent ni l'écran affiché ni son temps. [restart] : tout changement relance la durée.
 */
export function useRotation<T extends Item>(items: T[], paused: boolean, restart: string) {
  const [key, setKey] = useState("");
  const [turn, setTurn] = useState(0);
  const latest = useRef(items);
  latest.current = items;
  const position = useRef(0);

  const found = items.findIndex((item) => item.key === key);
  // L'écran affiché a disparu (annonce finie) : on montre celui qui a pris sa place.
  const index = found >= 0 ? found : position.current < items.length ? position.current : 0;
  const current: T | undefined = items[index];
  const running = items.length > 1 && !paused;
  const currentKey = current?.key ?? "";
  const seconds = current?.seconds ?? 0;

  useEffect(() => { position.current = index; }, [index]);

  useEffect(() => {
    setKey(currentKey);
    if (!running) return;
    const timer = setTimeout(() => {
      const list = latest.current;
      const next = list[(list.findIndex((item) => item.key === currentKey) + 1) % list.length];
      if (next) setKey(next.key);
      setTurn((n) => n + 1);
    }, seconds * 1000);
    return () => clearTimeout(timer);
  }, [currentKey, seconds, running, restart, turn]);

  /** Change chaque fois que la durée repart : la clé du décompte. */
  const cycle = `${turn}/${currentKey}/${seconds}/${restart}`;
  return { current, running, cycle };
}
