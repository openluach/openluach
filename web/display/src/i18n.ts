import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import fr from "./locales/fr/display.json";
import he from "./locales/he/display.json";
import en from "./locales/en/display.json";

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, he: { translation: he }, en: { translation: en } },
  lng: "fr",
  fallbackLng: "fr",
  interpolation: { escapeValue: false },
});

export default i18n;
