import { useTranslation } from "react-i18next";
import logo from "@/assets/logo.svg";

/** La mention que NOTICE.md demande de conserver ; elle ne se traduit pas. */
const ATTRIBUTION = "OpenLuach, créé par Lirone Chimoni";

const files = [
  { file: "mentions.txt", key: "about.notice" },
  { file: "licence.txt", key: "about.license_text" },
  { file: "bibliotheques.txt", key: "about.libraries" },
];

export default function AboutPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 md:p-8" data-testid="about">
      <h1 className="text-2xl font-semibold">{t("about.title")}</h1>
      <div className="flex items-center gap-4">
        <img src={logo} alt="" className="h-16 w-16" />
        <p className="font-medium" lang="fr" dir="ltr">{ATTRIBUTION}</p>
      </div>
      <p>{t("about.free")}</p>
      <p className="text-muted-foreground">{t("about.warranty")}</p>
      <ul className="space-y-1">
        {files.map(({ file, key }) => (
          <li key={file}>
            <a className="inline-block py-2 underline underline-offset-4" href={`${import.meta.env.BASE_URL}${file}`} target="_blank" rel="noreferrer">{t(key)}</a>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{t("about.images")}</p>
    </div>
  );
}
