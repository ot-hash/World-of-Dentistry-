import { Languages } from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
export default function LanguageSwitcher() {
  const { isArabic, toggleLanguage } = useLanguage();
  return <button type="button" onClick={toggleLanguage} aria-label={isArabic ? "Switch language to English" : "غيّر اللغة إلى العربية"} title={isArabic ? "English" : "العربية"} className="fixed bottom-5 left-5 z-[80] inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white/95 px-4 py-3 text-xs font-black text-teal-900 shadow-xl backdrop-blur transition hover:-translate-y-0.5 hover:bg-teal-50"><Languages size={17}/><span>{isArabic ? "English" : "العربية"}</span></button>;
}
