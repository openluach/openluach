import { useState } from "react";
import { FitText } from "./FitText";

interface Props {
  kind: string;
  title?: string;
  /** Date et lieu d'un événement, par exemple. */
  detail?: string;
  body?: string;
  footer?: string;
  badge?: string;
  /** En plein écran : le texte peut être bien plus grand. */
  large?: boolean;
  /** « 1/2 » quand le texte tient sur plusieurs fiches. */
  page?: string;
  /** Adresse d'une image, à côté du texte ou seule. */
  image?: string;
  imageOnly?: boolean;
}

/** Fiche du panneau central : annonce, halakha, événement ou parrainage. */
export function NoticeCard({ kind, title, detail, body, footer, badge, large = false, page, image, imageOnly = false }: Props) {
  // Une image perdue ne doit pas laisser un écran vide : le texte prend sa place.
  const [broken, setBroken] = useState(false);
  const picture = image && !broken ? <img className="notice-image" src={image} alt="" onError={() => setBroken(true)} /> : null;
  if (picture && imageOnly) return <div className="notice notice-poster" data-testid="notice">{picture}</div>;
  return (
    <div className="notice" data-testid="notice">
      <div className="panel-title display">{kind}{page && <span className="notice-page num" dir="ltr">{page}</span>}</div>
      <div className={`notice-main${picture ? " with-image" : ""}`}>
      {picture}
      <div className="notice-content">
        {badge && <div className="notice-badge">{badge}</div>}
        {title && <div className="notice-title display">{title}</div>}
        {detail && <div className="notice-detail">{detail}</div>}
        {body && <FitText text={body} max={large ? 84 : 46} min={large ? 34 : 22} />}
        {footer && <div className="notice-footer">{footer}</div>}
      </div>
      </div>
    </div>
  );
}
