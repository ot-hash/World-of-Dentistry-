import { Link } from "react-router-dom";

type LegalConsentProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  subject: "patient" | "dentist";
};

export default function LegalConsent({ checked, onChange, subject }: LegalConsentProps) {
  const subjectLabel = subject === "dentist" ? "بصفتي طبيباً/طبيبة" : "بصفتي مستخدماً/مريضاً";

  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 p-4 text-sm leading-7 text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        required
        className="mt-1.5 h-5 w-5 shrink-0 accent-teal-700"
      />
      <span>
        {subjectLabel}، أقر بأنني قرأت وفهمت وأوافق على{" "}
        <Link to="/legal/terms" target="_blank" rel="noreferrer" className="font-black text-teal-800 underline underline-offset-2">
          شروط الاستخدام
        </Link>{" "}
        و{" "}
        <Link to="/legal/privacy" target="_blank" rel="noreferrer" className="font-black text-teal-800 underline underline-offset-2">
          سياسة الخصوصية
        </Link>
        ، وأوافق على معالجة بياناتي بالقدر اللازم لتقديم خدمات Dental World.
        <span className="mt-1 block text-xs text-slate-500">الموافقة إلزامية لإنشاء الحساب أو إرسال طلب التسجيل.</span>
      </span>
    </label>
  );
}
