import type { EveningScreenData } from "@/core/types";

/** La hanoukia. On ajoute les bougies de droite à gauche ; le chamach est au milieu, plus haut. */
function Menorah({ lit }: { lit: number }) {
  const candle = (x: number, top: number, on: boolean, key: string) => (
    <g key={key} data-lit={on}>
      <rect x={x - 7} y={top} width="14" height={150 - top} rx="3" fill={on ? "#f4ead2" : "none"} stroke={on ? "#c9973f" : "currentColor"} strokeWidth="2" opacity={on ? 1 : 0.5} />
      {on && <path d={`M${x} ${top - 40}c11 14 14 22 14 29a14 14 0 0 1-28 0c0-7 3-15 14-29z`} fill="#f7b733" />}
      {on && <path d={`M${x} ${top - 22}c5 7 6 10 6 13a6 6 0 0 1-12 0c0-3 1-6 6-13z`} fill="#fff3c4" />}
    </g>
  );
  // De droite à gauche, en sautant la place du chamach.
  const places = [540, 480, 420, 360, 240, 180, 120, 60];
  return (
    <svg className="ev-menorah" viewBox="0 0 600 215" aria-hidden>
      {places.map((x, i) => candle(x, 80, i < lit, String(x)))}
      {candle(300, 48, true, "shamash")}
      <rect x="35" y="150" width="530" height="12" rx="6" fill="#c9973f" />
      <path d="M288 162h24v26h48a10 10 0 0 1 10 10v8H230v-8a10 10 0 0 1 10-10h48z" fill="#c9973f" />
    </svg>
  );
}

/** Le soir : le compte du Omer, ou les lumières de Hanouka, avec ce qu'on dit. */
export function EveningScreen({ item }: { item: EveningScreenData }) {
  return (
    <div className="evening" data-testid={`evening-${item.key}`}>
      <div className="ev-title display">{item.title}</div>
      {item.key === "chanukah" ? <Menorah lit={item.count} /> : <div className="ev-count num">{item.count}</div>}
      {item.blessings.map((line) => <div key={line} className="ev-blessing" lang="he" dir="rtl">{line}</div>)}
      {item.text && <div className="ev-text display" lang="he" dir="rtl">{item.text}</div>}
      {item.note && <div className="ev-note">{item.note}</div>}
    </div>
  );
}
