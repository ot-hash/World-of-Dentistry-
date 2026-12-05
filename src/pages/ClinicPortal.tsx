import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, CheckCircle2, Clock3, FileUp, ShieldCheck } from "lucide-react";
import { supabase } from "../lib/supabase";

type Clinic={id:string;name:string;city:string};
type Plan={id:string;name:string;duration_days:number;price_lyd:number;description:string|null};
type Subscription={id:string;plan_id:string;status:string;starts_at:string|null;ends_at:string|null};
type Request={id:string;plan_id:string;status:string;amount_lyd:number;admin_note:string|null;created_at:string};

export default function ClinicPortal(){
 const navigate=useNavigate();
 const [userId,setUserId]=useState("");
 const [clinics,setClinics]=useState<Clinic[]>([]);
 const [clinicId,setClinicId]=useState("");
 const [plans,setPlans]=useState<Plan[]>([]);
 const [subscription,setSubscription]=useState<Subscription|null>(null);
 const [requests,setRequests]=useState<Request[]>([]);
 const [planId,setPlanId]=useState("");
 const [method,setMethod]=useState("تحويل مصرفي");
 const [reference,setReference]=useState("");
 const [receipt,setReceipt]=useState<File|null>(null);
 const [preview,setPreview]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");

 const load=useCallback(async()=>{
  setError("");
  const {data:auth}=await supabase.auth.getUser();
  if(!auth.user){navigate("/login",{replace:true});return;}
  setUserId(auth.user.id);
  const [c,p]=await Promise.all([
   supabase.from("clinics").select("id,name,city").eq("owner_user_id",auth.user.id).order("name"),
   supabase.from("subscription_plans").select("id,name,duration_days,price_lyd,description").eq("is_active",true).order("price_lyd")
  ]);
  if(c.error||p.error){setError(c.error?.message||p.error?.message||"تعذر تحميل البيانات.");return;}
  const owned=(c.data||[]) as Clinic[];
  setClinics(owned);setPlans((p.data||[]) as Plan[]);
  if(!clinicId&&owned[0])setClinicId(owned[0].id);
  else if(clinicId&&!owned.some(x=>x.id===clinicId))setClinicId(owned[0]?.id||"");
 },[navigate,clinicId]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!clinicId)return;
  let active=true;
  const refresh=async()=>{
   const [s,r]=await Promise.all([
    supabase.from("clinic_subscriptions").select("id,plan_id,status,starts_at,ends_at").eq("clinic_id",clinicId).maybeSingle(),
    supabase.from("subscription_payment_requests").select("id,plan_id,status,amount_lyd,admin_note,created_at").eq("clinic_id",clinicId).order("created_at",{ascending:false})
   ]);
   if(!active)return;
   if(!s.error&&!r.error){setSubscription(s.data as Subscription|null);setRequests((r.data||[]) as Request[]);}
  };
  const channel=supabase.channel("clinic-portal-"+clinicId)
   .on("postgres_changes",{event:"*",schema:"public",table:"subscription_payment_requests"},()=>{void refresh();})
   .on("postgres_changes",{event:"*",schema:"public",table:"clinic_subscriptions"},()=>{void refresh();})
   .subscribe();
  return ()=>{active=false;void supabase.removeChannel(channel);};
 },[clinicId]);

 useEffect(()=>{
  let cancelled=false;
  async function loadClinicData(){
   if(!clinicId)return;
   const [s,r]=await Promise.all([
    supabase.from("clinic_subscriptions").select("id,plan_id,status,starts_at,ends_at").eq("clinic_id",clinicId).maybeSingle(),
    supabase.from("subscription_payment_requests").select("id,plan_id,status,amount_lyd,admin_note,created_at").eq("clinic_id",clinicId).order("created_at",{ascending:false})
   ]);
   if(cancelled)return;
   if(s.error||r.error){setError(s.error?.message||r.error?.message||"تعذر تحميل حالة الاشتراك.");return;}
   setSubscription(s.data as Subscription|null);setRequests((r.data||[]) as Request[]);
  }
  void loadClinicData();return()=>{cancelled=true;};
 },[clinicId]);

 function chooseReceipt(file:File|null){
  if(!file)return;
  if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)||file.size>10*1024*1024){setError("الإيصال يجب أن يكون PDF أو صورة JPG/PNG/WebP وبحجم لا يتجاوز 10 ميغابايت.");return;}
  setError("");setReceipt(file);setPreview(file.type==="application/pdf"?"":URL.createObjectURL(file));
 }

 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setError("");setMessage("");
  if(!clinicId||!planId||!receipt){setError("اختر الباقة وارفع إثبات الدفع.");return;}
  const plan=plans.find(p=>p.id===planId);if(!plan){setError("الباقة المختارة غير متاحة.");return;}
  setBusy(true);
  try{
   const ext=receipt.type==="application/pdf"?"pdf":receipt.type==="image/png"?"png":receipt.type==="image/webp"?"webp":"jpg";
   const digest=await crypto.subtle.digest("SHA-256",await receipt.arrayBuffer());
   const receiptHash=Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,"0")).join("");
   const path=`${clinicId}/${userId}/${crypto.randomUUID()}.${ext}`;
   const {error:uploadError}=await supabase.storage.from("subscription-receipts").upload(path,receipt,{contentType:receipt.type,upsert:false});
   if(uploadError)throw uploadError;
   const {error:insertError}=await supabase.from("subscription_payment_requests").insert({
    clinic_id:clinicId,plan_id:planId,submitted_by:userId,amount_lyd:plan.price_lyd,
    payment_method:method,payment_reference:reference.trim()||null,receipt_path:path,receipt_hash:receiptHash,status:"pending"
   });
   if(insertError){await supabase.storage.from("subscription-receipts").remove([path]);if(insertError.message.includes("subscription_payment_receipt_hash_uidx"))throw new Error("هذا الإيصال سبق استخدامه في طلب اشتراك آخر.");if(insertError.message.includes("subscription_payment_reference_uidx"))throw new Error("رقم مرجع الدفع مستخدم في طلب سابق.");throw insertError;}
   setMessage("تم إرسال إثبات الدفع بنجاح. سيبقى الاشتراك بانتظار مراجعة المدير ولن يتفعّل إلا بعد تأكيد الدفع يدوياً.");
   setReceipt(null);setPreview("");setReference("");setPlanId("");
   const {data}=await supabase.from("subscription_payment_requests").select("id,plan_id,status,amount_lyd,admin_note,created_at").eq("clinic_id",clinicId).order("created_at",{ascending:false});
   setRequests((data||[]) as Request[]);
  }catch(e){setError(e instanceof Error?e.message:"تعذر إرسال طلب الدفع.");}
  finally{setBusy(false);}
 }

 const planName=(id:string)=>plans.find(p=>p.id===id)?.name||"باقة سابقة";
 const currentPlan=subscription?planName(subscription.plan_id):"لا يوجد اشتراك";
 const pending=requests.some(r=>r.status==="pending");
 return <main dir="rtl" className="min-h-screen bg-[#f3f7f8] text-slate-800 clinic-portal-page">
  <header className="border-b bg-white"><div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4"><Link to="/" className="font-black text-teal-800">🦷 Dental World</Link><Link to="/" className="text-sm font-bold text-slate-500">الرئيسية</Link></div></header>
  <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
   <section className="rounded-3xl bg-gradient-to-l from-[#073b3b] to-[#0e9189] p-6 text-white"><div className="flex items-center gap-3"><ShieldCheck size={30}/><div><h1 className="text-2xl font-black">بوابة اشتراكات العيادات</h1><p className="mt-1 text-sm text-teal-50">إدارة باقتك وإرسال إثبات الدفع بأمان</p></div></div></section>
   {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>}
   {message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{message}</p>}
   {clinics.length===0?<section className="rounded-2xl border bg-white p-8 text-center"><Building2 className="mx-auto mb-3 text-teal-700" size={32}/><h2 className="font-black">لا توجد عيادة مرتبطة بحسابك</h2><p className="mt-2 text-sm leading-6 text-slate-500">يجب أن يربط مدير المنصة حسابك بملكية العيادة أولاً. إذا قدمت طلب تسجيل عيادة، فسيتم ربطه عند اعتماد الطلب.</p><Link to="/register-clinic" className="mt-4 inline-flex rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white">تسجيل عيادة</Link></section>:<>
    <section className="rounded-2xl border bg-white p-5 shadow-sm">
     <label className="mb-2 block text-xs font-black text-slate-600">العيادة</label>
     <select value={clinicId} onChange={e=>setClinicId(e.target.value)} className="w-full rounded-xl border p-3">{clinics.map(c=><option key={c.id} value={c.id}>{c.name} — {c.city}</option>)}</select>
     <div className="mt-4 rounded-xl bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs text-slate-500">حالة الاشتراك الحالي</p><b className="mt-1 block">{currentPlan}</b></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(subscription?.status==="active"&&subscription.ends_at&&new Date(subscription.ends_at)>new Date()?"bg-emerald-100 text-emerald-700":"bg-amber-100 text-amber-800")}>{subscription?.status==="active"&&subscription.ends_at&&new Date(subscription.ends_at)>new Date()?"نشط":"غير نشط"}</span></div>{subscription?.ends_at&&<p className="mt-2 text-xs text-slate-500">ينتهي في: {new Date(subscription.ends_at).toLocaleDateString("ar-LY")}</p>}</div>
    </section>
    <section className="grid gap-5 lg:grid-cols-2">
     <div className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-black">باقات الاشتراك المتاحة</h2>{plans.length===0?<p className="mt-3 text-sm text-slate-500">لم يضف المدير باقات بعد.</p>:<div className="mt-3 space-y-2">{plans.map(p=><button key={p.id} onClick={()=>setPlanId(p.id)} className={"w-full rounded-xl border p-3 text-right "+(planId===p.id?"border-teal-600 bg-teal-50":"border-slate-200")}><span className="flex items-center justify-between gap-2"><b>{p.name}</b><strong className="text-teal-800">{Number(p.price_lyd).toLocaleString("ar-LY")} د.ل</strong></span><small className="mt-1 block text-slate-500">{p.duration_days} يوم · {p.description||"اشتراك عيادة"}</small></button>)}</div>}</div>
     <form onSubmit={e=>void submit(e)} className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-black">إرسال إثبات الدفع</h2><p className="mt-1 text-xs leading-5 text-slate-500">اختر الباقة، أرفق الإيصال، ثم انتظر مراجعة المدير. لا يتم التفعيل تلقائياً.</p>
      <label className="mt-4 block text-xs font-bold text-slate-600">طريقة الدفع<select value={method} onChange={e=>setMethod(e.target.value)} className="mt-1 w-full rounded-xl border p-3"><option>تحويل مصرفي</option><option>إيداع نقدي</option><option>وسيلة أخرى</option></select></label>
      <label className="mt-3 block text-xs font-bold text-slate-600">رقم المرجع (اختياري)<input value={reference} onChange={e=>setReference(e.target.value)} className="mt-1 w-full rounded-xl border p-3"/></label>
      <label className="mt-3 block text-xs font-bold text-slate-600">إيصال الدفع (PDF أو صورة) *<input required type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e=>chooseReceipt(e.target.files?.[0]||null)} className="mt-2 block w-full text-xs"/></label>
      {preview&&<img src={preview} alt="معاينة الإيصال" className="mt-3 h-32 rounded-xl object-contain"/>}
      {receipt?.type==="application/pdf"&&<p className="mt-2 text-xs text-teal-700">تم اختيار ملف PDF: {receipt.name}</p>}
      <button disabled={busy||!planId||!receipt||pending} className="mt-4 w-full rounded-xl bg-teal-700 py-3 text-sm font-black text-white disabled:opacity-40">{busy?"جارٍ إرسال الطلب...":pending?"لديك طلب قيد المراجعة":"إرسال إثبات الدفع"}</button>
     </form>
    </section>
    <section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-black">سجل طلبات الاشتراك</h2>{requests.length===0?<p className="mt-3 text-sm text-slate-500">لا توجد طلبات سابقة.</p>:<div className="mt-3 space-y-2">{requests.map(r=><article key={r.id} className="rounded-xl bg-slate-50 p-3"><div className="flex items-center justify-between gap-2"><b className="text-sm">{planName(r.plan_id)} · {Number(r.amount_lyd).toLocaleString("ar-LY")} د.ل</b><span className="text-xs font-bold">{r.status==="pending"?"قيد المراجعة":r.status==="approved"?"تمت الموافقة":"مرفوض"}</span></div><p className="mt-1 text-[11px] text-slate-500">{new Date(r.created_at).toLocaleString("ar-LY")}</p>{r.admin_note&&<p className="mt-2 text-xs text-rose-700">ملاحظة الإدارة: {r.admin_note}</p>}</article>)}</div>}</section>
   </>}
  </div>
 </main>;
}
