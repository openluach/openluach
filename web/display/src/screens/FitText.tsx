import { useLayoutEffect, useRef } from "react";

interface Props { text: string; max: number; min: number }

/** Un texte aussi grand que la place le permet, entre min et max pixels. */
export function FitText({ text, max, min }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let cancelled = false;
    const fit = () => {
      const el = ref.current;
      if (!el || cancelled) return;
      let size = max;
      el.style.fontSize = `${size}px`;
      while (size > min && el.scrollHeight > el.clientHeight) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    // Les polices peuvent arriver après le premier rendu et changer les largeurs.
    void document.fonts?.ready.then(fit);
    return () => { cancelled = true; };
  }, [text, max, min]);

  return <div ref={ref} className="fit-text">{text}</div>;
}
