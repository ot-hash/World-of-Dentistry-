import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, LogOut, MoreVertical, UserRound, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import PushNotificationManager from "./PushNotificationManager";
import ThemeToggle from "./ThemeToggle";

type Props = { role: "patient" | "dentist" | "admin"; userId: string; fullName: string; avatarUrl?: string | null; onCleanup?: () => void };

export default function ProfileSettingsMenu({ role, userId, fullName, avatarUrl, onCleanup }: Props) {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | null>(null);
  const [name, setName] = useState(fullName);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState(avatarUrl || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => { setName(fullName); setPreview(avatarUrl || ""); }, [fullName, avatarUrl]);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => () => { if (preview.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("اختر صورة JPG أو PNG أو WEBP لا يتجاوز حجمها 5 ميغابايت.");
      return;
    }
    setError(""); setPhoto(file); setPreview(URL.createObjectURL(file));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError("يرجى كتابة الاسم."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      let nextAvatar = avatarUrl || null;
      if (photo) {
        const ext = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
        const path = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("profile-photos").upload(path, photo, { contentType: photo.type, upsert: false });
        if (uploadError) throw uploadError;
        const { data } = supabase.storage.from("profile-photos").getPublicUrl(path);
        nextAvatar = data.publicUrl;
      }
      const { error: profileError } = await supabase.from("profiles").update({ full_name: name.trim(), avatar_url: nextAvatar }).eq("id", userId);
      if (profileError) throw profileError;
      if (role === "dentist") {
        const { error: dentistError } = await supabase.from("dentists").update({ full_name: name.trim(), image_url: nextAvatar }).eq("user_id", userId);
        if (dentistError) throw dentistError;
      }
      setNotice("تم تحديث ملفك الشخصي.");
      setMode(null);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ الملف الشخصي.");
    } finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    const { error: logoutError } = await supabase.auth.signOut();
    if (logoutError) { setError(logoutError.message); setBusy(false); return; }
    navigate("/login", { replace: true });
  }

  return <div className="relative" ref={rootRef}>
    <button type="button" onClick={() => setOpen(v => !v)} aria-label="إعدادات الحساب" aria-expanded={open} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-800">
      <MoreVertical size={20}/>
    </button>
    {open && <div className="absolute left-0 top-12 z-[80] w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
      <button onClick={() => { setMode("view"); setOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-slate-700 hover:bg-teal-50"><UserRound size={17}/> الملف الشخصي</button>
      <button onClick={() => { setMode("edit"); setOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-slate-700 hover:bg-teal-50"><Camera size={17}/> تعديل الاسم والصورة</button>
      <ThemeToggle inMenu />
      <PushNotificationManager inMenu />
      {role === "admin" && onCleanup && <button onClick={() => { setOpen(false); onCleanup(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-amber-800 hover:bg-amber-50"><UserRound size={17}/> تنظيف سجلات الرفض</button>}
      <button onClick={() => void logout()} disabled={busy} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-rose-700 hover:bg-rose-50"><LogOut size={17}/> تسجيل الخروج</button>
    </div>}
    {mode && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-black text-slate-900">{mode === "view" ? "الملف الشخصي" : "تعديل الملف الشخصي"}</h2><button onClick={() => { setMode(null); setError(""); }} aria-label="إغلاق" className="rounded-xl p-2 hover:bg-slate-100"><X size={19}/></button></div>
        {mode === "view" ? <div className="text-center">
          {preview ? <img src={preview} alt="الصورة الشخصية" className="mx-auto h-24 w-24 rounded-full object-cover ring-4 ring-teal-50"/> : <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-teal-50 text-3xl font-black text-teal-800">{(fullName || "م").trim().charAt(0)}</div>}
          <h3 className="mt-4 text-lg font-black">{fullName || "لم يحدد الاسم"}</h3><p className="mt-1 text-sm text-slate-500">{role === "dentist" ? "حساب طبيب" : role === "admin" ? "مدير المنصة" : "حساب مريض"}</p>
          <button onClick={() => setMode("edit")} className="mt-5 w-full rounded-xl bg-teal-700 py-3 font-bold text-white">تعديل الملف الشخصي</button>
        </div> : <form onSubmit={save} className="space-y-4">
          <div className="flex flex-col items-center gap-3">
            {preview ? <img src={preview} alt="معاينة الصورة الشخصية" className="h-24 w-24 rounded-full object-cover ring-4 ring-teal-50"/> : <div className="flex h-24 w-24 items-center justify-center rounded-full bg-teal-50 text-3xl text-teal-700"><UserRound/></div>}
            <label className="cursor-pointer rounded-xl border border-teal-200 px-4 py-2 text-sm font-bold text-teal-800"><Camera size={15} className="ml-2 inline"/> اختيار صورة شخصية<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} className="hidden"/></label>
          </div>
          <label className="block text-sm font-bold">الاسم الكامل<input value={name} onChange={e => setName(e.target.value)} maxLength={120} className="mt-2 w-full rounded-xl border p-3"/></label>
          {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          <div className="flex gap-2"><button disabled={busy} className="flex-1 rounded-xl bg-teal-700 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button><button type="button" onClick={() => setMode("view")} className="rounded-xl border px-4 font-bold text-slate-600">إلغاء</button></div>
        </form>}
        {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
      </section>
    </div>}
  </div>;
}
