import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function ClinicRegistration() {
  const navigate = useNavigate();
  const [userId, setUserId] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("مصراتة");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUserId(data.user.id);
    });
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(""); setSuccess("");
    if (!userId) { navigate("/login"); return; }
    if (!name.trim() || !city.trim() || !address.trim() || !phone.trim()) {
      setError("يرجى تعبئة اسم العيادة والمدينة والعنوان ورقم التواصل.");
      return;
    }
    setBusy(true);
    const { error: insertError } = await supabase.from("clinic_applications").insert({
      user_id: userId,
      clinic_name: name.trim(),
      city: city.trim(),
      address: address.trim(),
      contact_phone: phone.trim(),
      description: description.trim() || null,
      status: "pending"
    });
    if (insertError) setError("تعذر إرسال الطلب: " + insertError.message);
    else { setSuccess("وصل طلب تسجيل العيادة بنجاح. سيظهر للمرضى بعد مراجعته واعتماده من الإدارة."); setName(""); setAddress(""); setPhone(""); setDescription(""); }
    setBusy(false);
  }

  return <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800">
    <div className="mx-auto max-w-2xl">
      <Link to="/" className="mb-6 inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 font-bold text-teal-800">← الرجوع للرئيسية</Link>
      <section className="overflow-hidden rounded-3xl border bg-white shadow-xl">
        <div className="bg-gradient-to-l from-teal-950 to-teal-700 p-8 text-white">
          <p className="text-sm font-bold text-teal-200">انضم إلى شبكة Dental World</p>
          <h1 className="mt-2 text-3xl font-black">سجّل عيادتك معنا</h1>
          <p className="mt-3 text-sm leading-7 text-teal-50">أرسل بيانات العيادة، وسيقوم فريق الإدارة بمراجعة الطلب قبل نشره على المنصة.</p>
        </div>
        <form onSubmit={submit} className="space-y-5 p-6 sm:p-8">
          {!userId && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">يلزم تسجيل الدخول أولاً لإرسال طلب التسجيل.</div>}
          <label className="block text-sm font-bold">اسم العيادة<input value={name} onChange={e=>setName(e.target.value)} required maxLength={120} className="mt-2 w-full rounded-xl border p-3 outline-none focus:border-teal-600" placeholder="اسم العيادة"/></label>
          <label className="block text-sm font-bold">المدينة<input value={city} onChange={e=>setCity(e.target.value)} required maxLength={80} className="mt-2 w-full rounded-xl border p-3 outline-none focus:border-teal-600" placeholder="المدينة"/></label>
          <label className="block text-sm font-bold">العنوان<input value={address} onChange={e=>setAddress(e.target.value)} required maxLength={200} className="mt-2 w-full rounded-xl border p-3 outline-none focus:border-teal-600" placeholder="المنطقة والشارع أو أقرب معلم"/></label>
          <label className="block text-sm font-bold">رقم التواصل الخاص بالإدارة<input value={phone} onChange={e=>setPhone(e.target.value)} required maxLength={30} dir="ltr" className="mt-2 w-full rounded-xl border p-3 text-left outline-none focus:border-teal-600" placeholder="+218..."/></label>
          <label className="block text-sm font-bold">نبذة عن العيادة<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={4} maxLength={1000} className="mt-2 w-full rounded-xl border p-3 outline-none focus:border-teal-600" placeholder="التخصصات والخدمات والخبرات..."/></label>
          {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          {success&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-teal-700 py-3.5 font-black text-white disabled:opacity-50">{busy?"جارٍ إرسال الطلب...":"إرسال طلب تسجيل العيادة"}</button>
          <p className="text-xs leading-6 text-slate-500">رقم التواصل يُستخدم لمراجعة الطلب فقط، ولا يُعرض للمرضى. لا تنشر Dental World بيانات العيادة إلا بعد الاعتماد.</p>
        </form>
      </section>
    </div>
  </main>;
}
