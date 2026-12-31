import { useTranslation } from "react-i18next";
import type { MemorialRow } from "@/core/types";

interface Props {
  items: MemorialRow[];
  /** Colonnes de plaques ; la première prend toute la largeur si elle resterait seule. */
  columns?: number;
}

function Candle() {
  return (
    <svg className="candle" viewBox="0 0 30 80" aria-hidden>
      <circle cx="15" cy="18" r="15" fill="#ffb52e" opacity="0.25" />
      <path d="M15 2 C22 13 23 19 15 27 C7 19 8 13 15 2Z" fill="#ff9d1c" />
      <path d="M15 11 C18 17 18 21 15 25 C12 21 12 17 15 11Z" fill="#fff3c4" />
      <path d="M15 25 V32" stroke="#5a4632" strokeWidth="1.6" />
      <rect x="7" y="31" width="16" height="47" rx="2" fill="#fffaf0" stroke="#d9c39a" />
    </svg>
  );
}

/** Le souvenir : une plaque et une bougie par personne, la veilleuse au-dessus. */
export function MemorialWall({ items, columns = 2 }: Props) {
  const { t } = useTranslation();
  return (
    <div className="memorial-wall" data-testid="memorial-wall">
      <div className="memorial-head display">
        <span>{t("shul.bless_a")}</span>
        <i className="lamp" />
        <span>{t("shul.bless_b")}</span>
      </div>
      <div className="plaques" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {items.map((m, i) => (
          <div
            key={m.name + m.hebrew_label}
            className={`plaque${columns > 1 && items.length % columns === 1 && i === 0 ? " wide" : ""}${m.is_today ? " today" : ""}`}
          >
            <Candle />
            <div>
              <div className="display plaque-name">{m.name}</div>
              {m.parents && <div className="plaque-parents">{t(m.male ? "shul.son_of" : "shul.daughter_of")} {m.parents}</div>}
              <div className="plaque-date">{m.hebrew_label}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
