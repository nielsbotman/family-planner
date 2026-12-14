import { useTranslation } from "react-i18next";

import { setLanguage } from "../i18n";

export function LangToggle() {
  const { i18n } = useTranslation();
  const isNl = i18n.language.startsWith("nl");
  return (
    <button
      onClick={() => setLanguage(isNl ? "en" : "nl")}
      className="rounded-full bg-white/80 px-3 py-2 text-2xl shadow"
      aria-label="NL / EN"
    >
      {isNl ? "🇳🇱" : "🇬🇧"}
    </button>
  );
}
