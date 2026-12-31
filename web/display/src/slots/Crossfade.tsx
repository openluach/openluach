import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const FADE_MS = 600;

/**
 * Passe d'un contenu à l'autre sans clignoter : le nouveau apparaît par-dessus l'ancien, retiré seulement
 * ensuite. Le changement se fait quand [id] change ; le parent doit avoir une taille et une position relative.
 */
export function Crossfade({ id, children }: { id: string; children: ReactNode }) {
  const [state, setState] = useState<{ id: string; leaving: { id: string; node: ReactNode } | null }>({ id, leaving: null });
  const last = useRef<ReactNode>(children);

  let { leaving } = state;
  if (state.id !== id) {
    leaving = { id: state.id, node: last.current };
    setState({ id, leaving });
  }

  useLayoutEffect(() => { last.current = children; });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, leaving: null })), FADE_MS + 50);
    return () => clearTimeout(timer);
  }, [leaving]);

  // Les clés gardent l'ancien contenu tel quel pendant le fondu, sans le recréer.
  return (
    <>
      {leaving && <div key={leaving.id} className="fade-layer leaving" aria-hidden>{leaving.node}</div>}
      <div key={id} className={`fade-layer${leaving ? " entering" : ""}`}>{children}</div>
    </>
  );
}
