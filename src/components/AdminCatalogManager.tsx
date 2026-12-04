import { useMemo, useState, type FormEvent } from "react";
import { Building2, Stethoscope, UploadCloud, ImagePlus } from "lucide-react";
import { supabase } from "../lib/supabase";

type Clinic = { id: string; name: string; city: string; address: string | null; image_url?: string | null };
type Profile = { id: string; full_name: string | null; role: string };
type Props = { clinics: Clinic[]; profiles: Profile[]; onCreated: () => Promise<void> };

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-teal-600";
const labelClass = "mb-1.5 block text-xs font-extrabold text-slate-600";

export default function AdminCatalogManager({ clinics, profiles, onCreated }: Props) {
  const [clinicForm, setClinicForm] = useState({ name: "", city: "", address: "", description: "", phone: "", owner_user_id: "" });
  const [doctorForm, setDoctorForm] = useState({ full_name: "", specialty: "", bio: "", clinic_id: "", user_id: "" });
  const [clinicFile, setClinicFile] = useState<File | null>(null);
  const [doctorFile, setDoctorFile] = useState<File | null>(null);
  const [clinicPreview, setClinicPreview] = useState("");
  const [doctorPreview, setDoctorPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dentistProfiles = useMemo(() => profiles.filter(p => p.role === "dentist"), [profiles]);

  function chooseImage(file: File | null, kind: "clinic" | "doctor") {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("الصورة يجب أن تكون JPG أو PNG أو WebP وبحجم لا يتجاوز 5 ميغابايت.");
      return;
    }
    setError("");
    const preview = URL.createObjectURL(file);
    if (kind === "clinic") { setClinicFile(file); setClinicPreview(preview); }
    else { setDoctorFile(file); setDoctorPreview(preview); }
  }

  async function uploadImage(file: File, bucket: "clinic-images" | "doctor-images") {
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  }

  async function createClinic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    let image_url: string | null = null;
    try {
      if (clinicFile) image_url = await uploadImage(clinicFile, "clinic-images");
      const { error: insertError } = await supabase.from("clinics").insert({
        name: clinicForm.name.trim(), city: clinicForm.city.trim(),
        address: clinicForm.address.trim() || null, description: clinicForm.description.trim() || null,
        phone: clinicForm.phone.trim() || null, owner_user_id: clinicForm.owner_user_id || null, image_url, is_active: true
      });
      if (insertError) throw insertError;
      setClinicForm({ name: "", city: "", address: "", description: "", phone: "", owner_user_id: "" });
      setClinicFile(null); setClinicPreview("");
      setMessage("تمت إضافة العيادة ونشرها.");
      await onCreated();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذرت إضافة العيادة."); }
    finally { setBusy(false); }
  }

  async function createDoctor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const image_url = doctorFile ? await uploadImage(doctorFile, "doctor-images") : null;
      const { error: insertError } = await supabase.from("dentists").insert({
        full_name: doctorForm.full_name.trim(), specialty: doctorForm.specialty.trim() || null,
        bio: doctorForm.bio.trim() || null, clinic_id: doctorForm.clinic_id || null,
        user_id: doctorForm.user_id || null, image_url, is_approved: true, is_active: true
      });
      if (insertError) throw insertError;
      setDoctorForm({ full_name: "", specialty: "", bio: "", clinic_id: "", user_id: "" });
      setDoctorFile(null); setDoctorPreview("");
      setMessage("تمت إضافة الطبيب واعتماده. " + (doctorForm.user_id ? "تم ربطه بحساب الطبيب المختار." : "لم يُربط بحساب دخول؛ يمكن ربطه لاحقاً من الإدارة."));
      await onCreated();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذرت إضافة الطبيب."); }
    finally { setBusy(false); }
  }

  return <section className="mb-5 grid gap-4 xl:grid-cols-2">
    <form onSubmit={e => void createClinic(e)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-cyan-50 p-3 text-cyan-700"><Building2/></span><div><h3 className="font-black">إضافة عيادة جديدة</h3><p className="text-xs text-slate-500">أدخل البيانات وارفع صورة واجهة العيادة</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className={labelClass}>اسم العيادة *</span><input required maxLength={120} className={inputClass} value={clinicForm.name} onChange={e=>setClinicForm(v=>({...v,name:e.target.value}))}/></label>
        <label><span className={labelClass}>المدينة *</span><input required maxLength={80} className={inputClass} value={clinicForm.city} onChange={e=>setClinicForm(v=>({...v,city:e.target.value}))}/></label>
        <label className="sm:col-span-2"><span className={labelClass}>العنوان</span><input className={inputClass} value={clinicForm.address} onChange={e=>setClinicForm(v=>({...v,address:e.target.value}))}/></label>
        <label><span className={labelClass}>هاتف التواصل (للاستخدام الإداري)</span><input className={inputClass} value={clinicForm.phone} onChange={e=>setClinicForm(v=>({...v,phone:e.target.value}))}/></label>
        <label><span className={labelClass}>حساب مالك العيادة (اختياري)</span><select className={inputClass} value={clinicForm.owner_user_id} onChange={e=>setClinicForm(v=>({...v,owner_user_id:e.target.value}))}><option value="">لم يتم ربط مالك</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.full_name||p.id} · {p.role}</option>)}</select></label>
        <label><span className={labelClass}>وصف مختصر</span><input className={inputClass} value={clinicForm.description} onChange={e=>setClinicForm(v=>({...v,description:e.target.value}))}/></label>
      </div>
      <label className="mt-3 block"><span className={labelClass}>صورة العيادة</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>chooseImage(e.target.files?.[0]||null,"clinic")} className="block w-full text-xs text-slate-500"/></label>
      {clinicPreview && <img src={clinicPreview} alt="معاينة صورة العيادة" className="mt-3 h-36 w-full rounded-xl object-cover"/>}
      <button disabled={busy} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-black text-white disabled:opacity-50"><UploadCloud size={17}/>{busy?"جارٍ الحفظ...":"إضافة العيادة"}</button>
    </form>

    <form onSubmit={e => void createDoctor(e)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-3 text-teal-700"><Stethoscope/></span><div><h3 className="font-black">إضافة طبيب جديد</h3><p className="text-xs text-slate-500">اعتماد الطبيب وإظهار صورته في الدليل</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className={labelClass}>اسم الطبيب *</span><input required maxLength={120} className={inputClass} value={doctorForm.full_name} onChange={e=>setDoctorForm(v=>({...v,full_name:e.target.value}))}/></label>
        <label><span className={labelClass}>التخصص</span><input className={inputClass} value={doctorForm.specialty} onChange={e=>setDoctorForm(v=>({...v,specialty:e.target.value}))}/></label>
        <label className="sm:col-span-2"><span className={labelClass}>العيادة</span><select className={inputClass} value={doctorForm.clinic_id} onChange={e=>setDoctorForm(v=>({...v,clinic_id:e.target.value}))}><option value="">بدون ربط بعيادة</option>{clinics.map(c=><option key={c.id} value={c.id}>{c.name} — {c.city}</option>)}</select></label>
        <label className="sm:col-span-2"><span className={labelClass}>ربط بحساب طبيب موجود (اختياري)</span><select className={inputClass} value={doctorForm.user_id} onChange={e=>setDoctorForm(v=>({...v,user_id:e.target.value}))}><option value="">لا يوجد حساب مرتبط</option>{dentistProfiles.map(p=><option key={p.id} value={p.id}>{p.full_name||p.id}</option>)}</select></label>
        <label className="sm:col-span-2"><span className={labelClass}>نبذة تعريفية</span><textarea rows={2} className={inputClass} value={doctorForm.bio} onChange={e=>setDoctorForm(v=>({...v,bio:e.target.value}))}/></label>
      </div>
      <label className="mt-3 block"><span className={labelClass}>الصورة الشخصية للطبيب</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>chooseImage(e.target.files?.[0]||null,"doctor")} className="block w-full text-xs text-slate-500"/></label>
      {doctorPreview && <img src={doctorPreview} alt="معاينة صورة الطبيب" className="mx-auto mt-3 h-36 w-36 rounded-2xl object-cover"/>}
      <button disabled={busy} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-black text-white disabled:opacity-50"><ImagePlus size={17}/>{busy?"جارٍ الحفظ...":"إضافة الطبيب واعتماده"}</button>
    </form>
    {(error||message)&&<div className={"xl:col-span-2 rounded-xl p-3 text-sm font-bold "+(error?"bg-rose-50 text-rose-700":"bg-emerald-50 text-emerald-700")}>{error||message}</div>}
  </section>;
}
