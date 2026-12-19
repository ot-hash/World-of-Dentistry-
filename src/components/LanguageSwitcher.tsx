import { Languages } from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
export default function LanguageSwitcher() {
  const { isArabic, toggleLanguage } = useLanguage();
  return <button type="button" onClick={toggleLanguage} aria-label={isArabic ? "Switch language to English" : "غيّر اللغة إلى العربية"} title={isArabic ? "English" : "العربية"} className="inline-flex items-center justify-center gap-2 rounded-full border border-teal-200/40 bg-white/10 px-5 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-white/20"><Languages size={17}/><span>{isArabic ? "English" : "العربية"}</span></button>;
}
