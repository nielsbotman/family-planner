import { useTranslation } from "react-i18next";

type Bilingual<K extends string> = Record<`${K}_nl` | `${K}_en`, string>;

/** Pick the Dutch or English variant of a field, e.g. pick(step, "label"). */
export function useLocalized() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith("nl") ? "nl" : "en";
  const pick = <K extends string>(item: Bilingual<K>, key: K): string =>
    (item as Record<string, string>)[`${key}_${lang}`];
  return { lang, pick };
}
