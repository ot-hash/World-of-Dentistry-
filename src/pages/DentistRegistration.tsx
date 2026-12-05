import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function DentistRegistration() {
  const navigate = useNavigate();
  const [userId, setUserId] = useState("");
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [customSpecialty, setCustomSpecialty] = useState("");
  const [clinicName, setClinicName] = useState("");
  const [clinicCity, setClinicCity] = useState("");
  const [bio, setBio] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) setUserId(data.user.id);
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!userId) {
      navigate("/login", { state: { from: "/register-dentist" } });
      return;
    }
    if (specialty === "تخصص آخر" && !customSpecialty.trim()) {
      setError("يرجى كتابة اسم التخصص.");
      return;
    }
    if (!clinicName.trim() || !clinicCity.trim()) {
      setError("يرجى كتابة اسم العيادة والمدينة.");
      return;
    }

    setBusy(true);
    const { error: insertError } = await supabase.from("dentist_applications").insert({
      user_id: userId,
      full_name: name.trim(),
      specialty: (specialty === "تخصص آخر" ? customSpecialty : specialty).trim(),
      clinic_id: null,
      clinic_name: clinicName.trim(),
      clinic_city: clinicCity.trim(),
      bio: bio.trim() || null,
      status: "pending"
    });

    if (insertError) {
      setError("تعذر إرسال الطلب: " + insertError.message);
    } else {
      setSuccess("تم استلام طلبك بنجاح. ستراجع الإدارة بياناتك والعيادة، وإذا كانت العيادة جديدة ستُضاف أولاً بشكل غير ظاهر للمرضى إلى أن تعتمدها الإدارة.");
      setName("");
      setSpecialty("");
      setCustomSpecialty("");
      setClinicName("");
      setClinicCity("");
      setBio("");
    }
    setBusy(false);
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 dentist-registration-page">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="mb-6 inline-flex rounded-xl border bg-white px-4 py-2 font-bold text-teal-800">← الرجوع للرئيسية</Link>
        <section className="overflow-hidden rounded-3xl border bg-white shadow-xl">
          <div className="bg-gradient-to-l from-[#073b3b] to-[#0e9189] p-8 text-white">
            <p className="text-sm font-bold text-teal-100">انضم إلى شبكة Dental World</p>
            <h1 className="mt-2 text-3xl font-black">سجّل كطبيب أسنان</h1>
            <p className="mt-3 text-sm leading-7 text-teal-50">اكتب بياناتك المهنية واسم العيادة التي تعمل بها. لا تحتاج إلى البحث عنها في قائمة؛ الإدارة ستراجع بيانات العيادة وتربطك بها.</p>
          </div>
          <form onSubmit={(event) => void submit(event)} className="space-y-5 p-6 sm:p-8">
            <label className="block text-sm font-bold">الاسم الكامل
              <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="د. الاسم الكامل"/>
            </label>
            <label className="block text-sm font-bold">التخصص
              <select required value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3">
                <option value="">اختر التخصص</option>
                <option>طبيب أسنان عام</option>
                <option>علاج العصب</option>
                <option>جراحة الفم والأسنان</option>
                <option>أمراض اللثة</option>
                <option>تقويم الأسنان</option>
                <option>تركيبات وتجميل الأسنان</option>
                <option>زراعة الأسنان</option>
                <option>طب أسنان الأطفال</option>
                <option>طب الفم</option>
                <option>تخصص آخر</option>
              </select>
            </label>
            {specialty === "تخصص آخر" && <label className="block text-sm font-bold">اكتب التخصص
              <input required maxLength={120} value={customSpecialty} onChange={(e) => setCustomSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="اكتب التخصص الطبي"/>
            </label>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold">اسم العيادة
                <input required maxLength={120} value={clinicName} onChange={(e) => setClinicName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="اكتب اسم العيادة"/>
              </label>
              <label className="block text-sm font-bold">مدينة العيادة
                <input required maxLength={80} value={clinicCity} onChange={(e) => setClinicCity(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="مثال: مصراتة"/>
              </label>
            </div>
            <p className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-xs leading-6 text-teal-900">إذا كانت العيادة مسجلة بالفعل فستربط الإدارة طلبك بها. وإذا لم تكن موجودة، ستنشئها الإدارة وتراجعها قبل إظهارها للمرضى.</p>
            <label className="block text-sm font-bold">نبذة مهنية
              <textarea rows={4} maxLength={1000} value={bio} onChange={(e) => setBio(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="الخبرة والخدمات التي تقدمها (اختياري)"/>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            {success && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-teal-700 py-3.5 font-black text-white disabled:opacity-50">{busy ? "جارٍ إرسال الطلب..." : "إرسال طلب الانضمام كطبيب"}</button>
          </form>
        </section>
      </div>
    </main>
  );
}
