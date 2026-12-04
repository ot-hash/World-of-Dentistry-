import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

type Clinic={id:string;name:string;city:string};
export default function DentistRegistration(){
 const navigate=useNavigate();
 const [userId,setUserId]=useState("");
 const [clinics,setClinics]=useState<Clinic[]>([]);
 const [name,setName]=useState("");
 const [specialty,setSpecialty]=useState("");
 const [clinicId,setClinicId]=useState("");
 const [license,setLicense]=useState("");
 const [bio,setBio]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 useEffect(()=>{
  let active=true;
  async function init(){
   const [{data:auth},{data,error:clinicError}]=await Promise.all([
    supabase.auth.getUser(),
    supabase.from("clinics").select("id,name,city").eq("is_active",true).order("name")
   ]);
   if(!active)return;
   if(auth.user)setUserId(auth.user.id);
   if(clinicError)setError("تعذر تحميل العيادات: "+clinicError.message);
   setClinics((data||[]) as Clinic[]);
   if(data?.[0])setClinicId(data[0].id);
  }
  void init();return()=>{active=false;};
 },[]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setError("");setSuccess("");
  if(!userId){navigate("/login",{state:{from:"/register-dentist"}});return;}
  setBusy(true);
  const {error:insertError}=await supabase.from("dentist_applications").insert({
   user_id:userId,full_name:name.trim(),specialty:specialty.trim(),clinic_id:clinicId,
   license_number:license.trim(),bio:bio.trim()||null,status:"pending"
  });
  if(insertError)setError("تعذر إرسال الطلب: "+insertError.message);
  else{setSuccess("تم استلام طلب انضمامك بنجاح. سيراجع المدير بياناتك، ولن يظهر ملفك للمرضى قبل الاعتماد.");setName("");setSpecialty("");setLicense("");setBio("");}
  setBusy(false);
 }
 return <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800">
  <div className="mx-auto max-w-2xl">
   <Link to="/" className="mb-6 inline-flex rounded-xl border bg-white px-4 py-2 font-bold text-teal-800">← الرجوع للرئيسية</Link>
   <section className="overflow-hidden rounded-3xl border bg-white shadow-xl">
    <div className="bg-gradient-to-l from-[#073b3b] to-[#0e9189] p-8 text-white">
     <p className="text-sm font-bold text-teal-100">انضم إلى شبكة Dental World</p>
     <h1 className="mt-2 text-3xl font-black">سجّل كطبيب أسنان</h1>
     <p className="mt-3 text-sm leading-7 text-teal-50">أرسل بياناتك المهنية واختر العيادة التي تعمل بها. اعتماد المدير مطلوب قبل ظهور ملفك واستقبال الحجوزات.</p>
    </div>
    <form onSubmit={e=>void submit(e)} className="space-y-5 p-6 sm:p-8">
     {!userId&&<p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">يلزم تسجيل الدخول أولاً لإرسال طلب الانضمام.</p>}
     <label className="block text-sm font-bold">الاسم الكامل<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="د. الاسم الكامل"/></label>
     <label className="block text-sm font-bold">التخصص<input required maxLength={120} value={specialty} onChange={e=>setSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="مثال: علاج العصب، جراحة الفم"/></label>
     <label className="block text-sm font-bold">العيادة<select required value={clinicId} onChange={e=>setClinicId(e.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">اختر العيادة</option>{clinics.map(c=><option key={c.id} value={c.id}>{c.name} — {c.city}</option>)}</select>{clinics.length===0&&<small className="mt-1 block text-amber-700">لا توجد عيادات نشطة حالياً. يمكن تسجيل العيادة أولاً.</small>}</label>
     <label className="block text-sm font-bold">رقم مزاولة المهنة / الترخيص<input required maxLength={100} value={license} onChange={e=>setLicense(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="رقم الترخيص المهني"/></label>
     <label className="block text-sm font-bold">نبذة مهنية<textarea rows={4} maxLength={1000} value={bio} onChange={e=>setBio(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="الخبرة والخدمات التي تقدمها (اختياري)"/></label>
     {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
     {success&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
     <button disabled={busy||!userId||clinics.length===0} className="w-full rounded-xl bg-teal-700 py-3.5 font-black text-white disabled:opacity-50">{busy?"جارٍ إرسال الطلب...":"إرسال طلب الانضمام كطبيب"}</button>
     <p className="text-xs leading-6 text-slate-500">بيانات الترخيص مخصصة لمراجعة الإدارة ولا تُعرض في دليل الأطباء العام.</p>
    </form>
   </section>
  </div>
 </main>;
}
