import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./en.json";
import nl from "./nl.json";

const STORAGE_KEY = "planner.lang";

i18n.use(initReactI18next).init({
  resources: { nl: { translation: nl }, en: { translation: en } },
  lng: localStorage.getItem(STORAGE_KEY) ?? "nl",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

export function setLanguage(lang: "nl" | "en") {
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
  i18n.changeLanguage(lang);
}

export default i18n;
