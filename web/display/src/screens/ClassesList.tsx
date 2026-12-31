import { useTranslation } from "react-i18next";
import type { ClassLine } from "@/core/types";

interface Props {
  items: ClassLine[];
  page?: string;
  /** Grand écran large : les jours ont leur propre colonne. */
  wide?: boolean;
}

/** Les cours de la semaine : le sujet, le rav ou le lieu, les jours et l'heure. */
export function ClassesList({ items, page, wide = false }: Props) {
  const { t } = useTranslation();
  const days = (item: ClassLine) => (
    <span className="class-days">{[item.is_today && t("screens.class_today"), item.day_label].filter(Boolean).join(" · ")}</span>
  );
  return (
    <div className="classes" data-testid="classes-list">
      <h2 className="panel-title display">{t("screens.classes_title")}{page && <span className="classes-page num">{page}</span>}</h2>
      <div className="class-rows">
        {items.map((item, i) => (
          <div key={i} className={`class-row${item.is_today ? " today" : ""}`}>
            <div className="class-text">
              <span className="class-name display">{item.service}</span>
              {item.note && <span className="class-note">{item.note}</span>}
              {!wide && days(item)}
            </div>
            {wide && days(item)}
            <span className="class-times num">{item.times.map((time) => <span key={time}>{time}</span>)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
