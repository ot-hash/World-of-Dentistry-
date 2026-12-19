import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
export type AppLanguage = "ar" | "en";
type LanguageContextValue = { language: AppLanguage; isArabic: boolean; setLanguage: (language: AppLanguage) => void; toggleLanguage: () => void };
const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = "dental-world-language";
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<AppLanguage>(() => {
    try { return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "ar"; } catch { return "ar"; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.documentElement.dataset.language = language;
    try { localStorage.setItem(STORAGE_KEY, language); } catch { /* unavailable storage */ }
  }, [language]);
  const value = useMemo(() => ({ language, isArabic: language === "ar", setLanguage, toggleLanguage: () => setLanguage(v => v === "ar" ? "en" : "ar") }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}
