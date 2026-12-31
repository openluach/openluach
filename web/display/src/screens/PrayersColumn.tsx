import { useTranslation } from "react-i18next";
import type { ServiceLine } from "@/core/types";

interface Props {
  title: string;
  lines: ServiceLine[];
  /** En plein écran : textes agrandis, en deux colonnes sur un écran large, en une seule sur un écran en hauteur. */
  large?: "wide" | "tall";
  /** L'office à mettre en valeur. */
  next?: { service: string; index: number; time?: string };
}

const HEBREW_ORDER = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳"];

const rowsOf = (lines: ServiceLine[]) => lines.reduce((n, l) => n + (l.times.length > 1 ? l.times.length + 1 : 1) + (l.note ? 0.5 : 0), 0);

/** Deux moitiés de hauteur proche, sans séparer un office de ses minyanim. */
function halves(lines: ServiceLine[]): ServiceLine[][] {
  const half = rowsOf(lines) / 2;
  let cut = 1;
  while (cut < lines.length && rowsOf(lines.slice(0, cut + 1)) <= Math.ceil(half)) cut++;
  return [lines.slice(0, cut), lines.slice(cut)];
}

function fontSize(rows: number, large: Props["large"]): number {
  if (large === "wide") return rows <= 5 ? 62 : rows <= 7 ? 54 : 42;
  if (large === "tall") return rows <= 8 ? 76 : rows <= 11 ? 62 : 48;
  return rows <= 7 ? 40 : rows <= 9 ? 34 : 28;
}

/** Un panneau d'offices. Plusieurs minyanim : le nom, puis une ligne par minyan. */
export function PrayersColumn({ title, lines, large, next }: Props) {
  const { t, i18n } = useTranslation();
  const groups = large === "wide" && rowsOf(lines) > 4 && lines.length > 1 ? halves(lines) : [lines];
  const size = fontSize(Math.max(...groups.map(rowsOf)), large);
  const mark = (line: ServiceLine, index: number) => (next?.service === line.service && next.index === index && (!next.time || next.time === line.times[index]) ? " next" : "");
  const order = (i: number) => (i18n.language.startsWith("he") ? HEBREW_ORDER[i] ?? i + 1 : i + 1);
  return (
    <div className={`prayers${large ? ` ${large}` : ""}`} data-testid="prayers-column">
      <h2 className="panel-title display">{title}</h2>
      <div className="prayer-groups">
        {groups.map((group, g) => (
          <div key={g} className="prayer-rows" style={{ fontSize: size }}>
            {group.map((line, k) => [
              <div key={k} className={`prayer-row${line.times.length === 1 ? mark(line, 0) : ""}`}>
                <span className="display">{line.service}{line.note && <small className="prayer-note">{line.note}</small>}</span>
                {line.times.length === 1 && <span className="num">{line.times[0]}</span>}
              </div>,
              ...(line.times.length > 1 ? line.times : []).map((time, i) => (
                <div key={`${k}-${i}`} className={`prayer-row minyan${mark(line, i)}`}>
                  <span>{t("shul.minyan")} {order(i)}</span>
                  <span className="num">{time}</span>
                </div>
              )),
            ])}
          </div>
        ))}
      </div>
    </div>
  );
}
