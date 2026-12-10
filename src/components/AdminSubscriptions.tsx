import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Clock3, CreditCard, FileText, Plus, RefreshCw, XCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type Plan = { id: string; name: string; duration_days: number; price_lyd: number; description: string | null; is_active: boolean };
type Clinic = { id: string; name: string; city: string };
type Request = { id: string; clinic_id: string; plan_id: string; application_id: string | null; amount_lyd: number; payment_method: string; payment_reference: string | null; receipt_path: string; status: string; admin_note: string | null; created_at: string; submitted_by: string };
type DentistApplication = { id: string; full_name: string; specialty: string | null; contact_email: string | null; contact_phone: string | null };
type PaymentSettings = { bank_name: string; account_name: string; account_number: string; wallet_name: string; wallet_number: string; transfer_instructions: string };
type Subscription = { id: string; clinic_id: string; plan_id: string; status: string; starts_at: string | null; ends_at: string | null };

const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-teal-600";
export default function AdminSubscriptions() {
  const [plans,setPlans] = useState<Plan[]>([]);
  const [clinics,setClinics] = useState<Clinic[]>([]);
  const [requests,setRequests] = useState<Request[]>([]);
  const [subscriptions,setSubscriptions] = useState<Subscription[]>([]);
  const [applications,setApplications] = useState<DentistApplication[]>([]);
  const [paymentSettings,setPaymentSettings] = useState<PaymentSettings>({bank_name:"",account_name:"",account_number:"",wallet_name:"",wallet_number:"",transfer_instructions:""});
  const [receiptUrls,setReceiptUrls] = useState<Record<string,string>>({});
  const [form,setForm] = useState({name:"",duration_days:"30",price_lyd:"",description:""});
  const [editingPlan,setEditingPlan] = useState<string|null>(null);
  const [editForm,setEditForm] = useState({name:"",duration_days:"30",price_lyd:"",description:""});
  const [busy,setBusy] = useState("");
  const [note,setNote] = useState<Record<string,string>>({});
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");

  const refreshReceiptUrls = useCallback(async (paths: string[]) => {
    const uniquePaths = [...new Set(paths.filter(Boolean))];
    if (!uniquePaths.length) {
      setReceiptUrls({});
      return;
    }
    const signed = await Promise.all(uniquePaths.map(async path => {
      const {data,error:signError} = await supabase.storage
        .from("subscription-receipts")
        .createSignedUrl(path, 300);
      return signError || !data?.signedUrl ? null : [path,data.signedUrl] as const;
    }));
    setReceiptUrls(Object.fromEntries(signed.filter((x): x is readonly [string,string] => !!x)));
  },[]);

  const load = useCallback(async () => {
    setError("");
    const [p,c,r,s,a,settings] = await Promise.all([
      supabase.from("subscription_plans").select("id,name,duration_days,price_lyd,description,is_active").order("created_at",{ascending:false}),
      supabase.from("clinics").select("id,name,city").order("name"),
      supabase.from("subscription_payment_requests").select("id,clinic_id,plan_id,application_id,amount_lyd,payment_method,payment_reference,receipt_path,status,admin_note,created_at,submitted_by").order("created_at",{ascending:false}),
      supabase.from("clinic_subscriptions").select("id,clinic_id,plan_id,status,starts_at,ends_at").order("updated_at",{ascending:false}),
      supabase.from("dentist_applications").select("id,full_name,specialty,contact_email,contact_phone").order("created_at",{ascending:false}),
      supabase.from("dentist_payment_settings").select("bank_name,account_name,account_number,wallet_name,wallet_number,transfer_instructions").eq("id",true).maybeSingle()
    ]);
    const failed = p.error || c.error || r.error || s.error || a.error || settings.error;
    if (failed) setError(failed.message);
    setPlans((p.data||[]) as Plan[]); setClinics((c.data||[]) as Clinic[]);
    setRequests((r.data||[]) as Request[]); setSubscriptions((s.data||[]) as Subscription[]);
    setApplications((a.data||[]) as DentistApplication[]);
    if(settings.data) setPaymentSettings({
      bank_name:settings.data.bank_name||"",account_name:settings.data.account_name||"",
      account_number:settings.data.account_number||"",wallet_name:settings.data.wallet_name||"",
      wallet_number:settings.data.wallet_number||"",transfer_instructions:settings.data.transfer_instructions||""
    });
    const paths = (r.data||[]).filter((x:Request)=>x.receipt_path).map((x:Request)=>x.receipt_path);
    await refreshReceiptUrls(paths);
  },[refreshReceiptUrls]);

  useEffect(()=>{void load();},[load]);

  // Signed receipt URLs expire after five minutes; refresh them every four minutes
  // while the admin page remains open so old requests remain reviewable.
  useEffect(()=>{
    const paths = requests.map(r=>r.receipt_path).filter(Boolean);
    if (!paths.length) return;
    const timer = window.setInterval(()=>{void refreshReceiptUrls(paths);},4*60*1000);
    return ()=>window.clearInterval(timer);
  },[requests,refreshReceiptUrls]);
  useEffect(()=>{
    const channel=supabase.channel("admin-subscription-updates")
      .on("postgres_changes",{event:"*",schema:"public",table:"subscription_payment_requests"},()=>{void load();})
      .on("postgres_changes",{event:"*",schema:"public",table:"clinic_subscriptions"},()=>{void load();})
      .subscribe();
    return ()=>{void supabase.removeChannel(channel);};
  },[load]);

  async function savePaymentSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy("settings"); setError(""); setMessage("");
    const {error:e1}=await supabase.from("dentist_payment_settings").upsert({
      id:true, ...paymentSettings, updated_at:new Date().toISOString()
    },{onConflict:"id"});
    if(e1) setError(e1.message); else setMessage("تم حفظ بيانات التحويل التي ستظهر للأطباء أثناء التسجيل.");
    setBusy("");
  }

  async function createPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy("plan"); setError(""); setMessage("");
    const {error:e1} = await supabase.from("subscription_plans").insert({
      name:form.name.trim(), duration_days:Number(form.duration_days),
      price_lyd:Number(form.price_lyd), description:form.description.trim()||null, is_active:true
    });
    if(e1) setError(e1.message);
    else {setMessage("تمت إضافة باقة الاشتراك.");setForm({name:"",duration_days:"30",price_lyd:"",description:""});await load();}
    setBusy("");
  }

  function beginEdit(plan:Plan) {
    setEditingPlan(plan.id);
    setEditForm({name:plan.name,duration_days:String(plan.duration_days),price_lyd:String(plan.price_lyd),description:plan.description||""});
    setError(""); setMessage("");
  }

  async function savePlan(plan:Plan) {
    if (!editForm.name.trim() || Number(editForm.duration_days)<1 || Number(editForm.price_lyd)<=0) {
      setError("تحقق من اسم الباقة والمدة والسعر."); return;
    }
    if (Number(editForm.duration_days) !== plan.duration_days) {
      const { count, error: pendingError } = await supabase
        .from("subscription_payment_requests")
        .select("id", { count: "exact", head: true })
        .eq("plan_id", plan.id)
        .eq("status", "pending");
      if (pendingError) { setError("تعذر التحقق من طلبات الدفع المعلقة: " + pendingError.message); return; }
      if ((count || 0) > 0) {
        setError("لا يمكن تغيير مدة هذه الباقة الآن لوجود طلب دفع قيد المراجعة. انتظر اعتماد الطلب أو رفضه، أو أنشئ باقة جديدة.");
        return;
      }
    }
    setBusy(plan.id); setError(""); setMessage("");
    const {error:e1}=await supabase.from("subscription_plans").update({
      name:editForm.name.trim(),duration_days:Number(editForm.duration_days),
      price_lyd:Number(editForm.price_lyd),description:editForm.description.trim()||null
    }).eq("id",plan.id);
    if(e1) setError(e1.message);
    else {setMessage("تم تحديث الباقة. الأسعار الجديدة لا تغيّر مبالغ الطلبات السابقة.");setEditingPlan(null);await load();}
    setBusy("");
  }

  async function deletePlan(plan:Plan) {
    setError(""); setMessage("");
    const [subs, payments]=await Promise.all([
      supabase.from("clinic_subscriptions").select("id",{count:"exact",head:true}).eq("plan_id",plan.id),
      supabase.from("subscription_payment_requests").select("id",{count:"exact",head:true}).eq("plan_id",plan.id)
    ]);
    if(subs.error||payments.error){setError(subs.error?.message||payments.error?.message||"تعذر التحقق من ارتباطات الباقة.");return;}
    const linked=(subs.count||0)+(payments.count||0);
    if(linked>0){
      setError(`لا يمكن حذف «${plan.name}» لأنها مرتبطة بـ ${subs.count||0} اشتراك و${payments.count||0} طلب دفع. أوقفها بدلاً من ذلك لحفظ السجلات المالية.`);
      return;
    }
    if(!window.confirm(`حذف باقة «${plan.name}» نهائياً؟ هذا الإجراء لا يمكن التراجع عنه.`)) return;
    setBusy(plan.id);
    const {error:e1}=await supabase.from("subscription_plans").delete().eq("id",plan.id);
    if(e1) setError(e1.message);
    else {setMessage("تم حذف الباقة غير المرتبطة بأي اشتراك أو طلب دفع.");await load();}
    setBusy("");
  }

  async function togglePlan(plan:Plan) {
    setBusy(plan.id); setError(""); setMessage("");
    const {error:e1} = await supabase.from("subscription_plans").update({is_active:!plan.is_active}).eq("id",plan.id);
    if(e1) setError(e1.message); else {setMessage(plan.is_active?"تم إيقاف الباقة عن الطلبات الجديدة.":"تم تفعيل الباقة.");await load();}
    setBusy("");
  }

  async function review(item:Request, approve:boolean) {
    if(item.application_id) { setError("طلبات اشتراك الأطباء المرتبطة بطلب انضمام تُراجع من تبويب «طلبات التسجيل» حتى يتم ربط الطبيب بالعيادة الصحيحة قبل تفعيل الاشتراك."); return; }
    if(approve && !window.confirm("هل تحققت من وصول المبلغ وصحة الإيصال؟ سيتم تفعيل الاشتراك بعد التأكيد.")) return;
    if(!approve && !window.confirm("تأكيد رفض طلب الاشتراك؟")) return;
    setBusy(item.id);setError("");setMessage("");
    const {data,error:e1}=await supabase.rpc("admin_review_subscription_payment",{
      p_request_id:item.id,p_approve:approve,p_admin_note:note[item.id]||null,p_target_clinic_id:null
    });
    if(e1) setError(e1.message);
    else if(!(data as {success?:boolean})?.success) setError("لم يتم اعتماد الطلب. تحقق من حالته.");
    else {setMessage(approve?"تم تأكيد الدفع وتفعيل الاشتراك يدوياً.":"تم رفض طلب الاشتراك.");await load();}
    setBusy("");
  }

  const clinicName=(id:string)=>{const c=clinics.find(x=>x.id===id);return c?c.name+" — "+c.city:"عيادة غير معروفة";};
  const planName=(id:string)=>plans.find(x=>x.id===id)?.name||"باقة غير معروفة";
  return <div className="space-y-6">
    <form onSubmit={e=>void createPlan(e)} className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-3 text-teal-700"><CreditCard/></span><div><h3 className="font-black">إعداد باقات الاشتراك</h3><p className="text-xs text-slate-500">حدد السعر والمدة التي ستظهر للعيادات</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-bold text-slate-600">اسم الباقة<input required maxLength={80} className={field+" mt-1"} value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="الباقة الشهرية"/></label>
        <label className="text-xs font-bold text-slate-600">مدة الاشتراك<select required className={field+" mt-1"} value={form.duration_days} onChange={e=>setForm(v=>({...v,duration_days:e.target.value}))}><option value="15">نصف شهر · 15 يوماً</option><option value="30">شهر كامل · 30 يوماً</option></select></label>
        <label className="text-xs font-bold text-slate-600">السعر بالدينار الليبي<input required type="number" min="0.01" step="0.01" className={field+" mt-1"} value={form.price_lyd} onChange={e=>setForm(v=>({...v,price_lyd:e.target.value}))}/></label>
        <label className="text-xs font-bold text-slate-600">وصف الباقة<input className={field+" mt-1"} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))}/></label>
      </div>
      <button disabled={busy==="plan"} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-black text-white disabled:opacity-50"><Plus size={16}/>إضافة الباقة</button>
    </form>
    {plans.length>0&&<section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{plans.map(p=><article key={p.id} className="rounded-2xl border bg-white p-4">
      {editingPlan===p.id?<div className="space-y-2">
        <label className="block text-xs font-bold">اسم الباقة<input className={field+" mt-1"} value={editForm.name} onChange={e=>setEditForm(v=>({...v,name:e.target.value}))}/></label>
        <label className="block text-xs font-bold">مدة الاشتراك<select className={field+" mt-1"} value={editForm.duration_days} onChange={e=>setEditForm(v=>({...v,duration_days:e.target.value}))}><option value="15">نصف شهر · 15 يوماً</option><option value="30">شهر كامل · 30 يوماً</option></select></label>
        <label className="block text-xs font-bold">السعر بالدينار<input type="number" min="0.01" step="0.01" className={field+" mt-1"} value={editForm.price_lyd} onChange={e=>setEditForm(v=>({...v,price_lyd:e.target.value}))}/></label>
        <label className="block text-xs font-bold">الوصف<input className={field+" mt-1"} value={editForm.description} onChange={e=>setEditForm(v=>({...v,description:e.target.value}))}/></label>
        <div className="flex gap-2"><button disabled={busy===p.id} onClick={()=>void savePlan(p)} className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white">حفظ التعديلات</button><button onClick={()=>setEditingPlan(null)} className="rounded-lg border px-3 py-2 text-xs font-bold">إلغاء</button></div>
      </div>:<>
        <div className="flex items-center justify-between gap-2"><b>{p.name}</b><span className={"rounded-full px-2 py-1 text-[10px] font-bold "+(p.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{p.is_active?"متاحة":"متوقفة"}</span></div>
        <p className="mt-2 text-2xl font-black text-teal-800">{Number(p.price_lyd).toLocaleString("ar-LY")} د.ل</p><p className="text-xs text-slate-500">{p.duration_days} يوم · {p.description||"اشتراك عيادة"}</p>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy===p.id} onClick={()=>void togglePlan(p)} className="rounded-lg border px-3 py-2 text-xs font-bold">{p.is_active?"إيقاف الباقة":"تفعيل الباقة"}</button><button disabled={!!busy} onClick={()=>beginEdit(p)} className="rounded-lg border border-teal-200 px-3 py-2 text-xs font-bold text-teal-800">تعديل</button><button disabled={!!busy} onClick={()=>void deletePlan(p)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">حذف نهائي</button></div>
      </>}
    </article>)}</section>}
    <form onSubmit={e=>void savePaymentSettings(e)} className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="mb-4"><h3 className="font-black">بيانات التحويل للأطباء الجدد</h3><p className="mt-1 text-xs text-slate-500">تظهر هذه البيانات في نموذج تسجيل الطبيب. اترك الحقول غير المستخدمة فارغة.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["bank_name","اسم المصرف"],["account_name","اسم صاحب الحساب"],["account_number","رقم الحساب"],["wallet_name","اسم المحفظة"],["wallet_number","رقم المحفظة"]] as const).map(([key,label])=><label key={key} className="text-xs font-bold text-slate-600">{label}<input className={field+" mt-1"} value={paymentSettings[key]} onChange={e=>setPaymentSettings(v=>({...v,[key]:e.target.value}))} maxLength={160}/></label>)}
      </div>
      <label className="mt-3 block text-xs font-bold text-slate-600">تعليمات التحويل<textarea rows={3} maxLength={1000} className={field+" mt-1"} value={paymentSettings.transfer_instructions} onChange={e=>setPaymentSettings(v=>({...v,transfer_instructions:e.target.value}))}/></label>
      <button disabled={busy==="settings"} className="mt-3 rounded-xl bg-teal-700 px-5 py-3 text-sm font-black text-white disabled:opacity-50">حفظ بيانات التحويل</button>
    </form>
    <section className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2"><div><h3 className="font-black">طلبات الدفع والمراجعة اليدوية</h3><p className="text-xs text-slate-500">لا يتفعّل أي اشتراك بمجرد رفع الإيصال</p></div><button onClick={()=>void load()} className="rounded-lg border p-2 text-slate-500"><RefreshCw size={16}/></button></div>
      {requests.length===0?<p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">لا توجد طلبات دفع حتى الآن.</p>:<div className="space-y-3">{requests.map(r=><article key={r.id} className="rounded-xl border p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><b>{clinicName(r.clinic_id)}</b><p className="mt-1 text-xs text-slate-500">{planName(r.plan_id)} · {Number(r.amount_lyd).toLocaleString("ar-LY")} د.ل</p>
        {r.application_id&&applications.find(a=>a.id===r.application_id)&&<p className="mt-1 text-xs font-bold text-teal-800">الطبيب: {applications.find(a=>a.id===r.application_id)?.full_name} · {applications.find(a=>a.id===r.application_id)?.specialty||"دون تخصص"}</p>}
        {r.application_id&&applications.find(a=>a.id===r.application_id)?.contact_phone&&<p className="mt-1 text-xs text-slate-500">الهاتف: {applications.find(a=>a.id===r.application_id)?.contact_phone}</p>}
        {r.application_id&&applications.find(a=>a.id===r.application_id)?.contact_email&&<p className="mt-1 text-xs text-slate-500">البريد: {applications.find(a=>a.id===r.application_id)?.contact_email}</p>}<p className="mt-1 text-xs text-slate-500">طريقة الدفع: {r.payment_method} {r.payment_reference?"· مرجع: "+r.payment_reference:""}</p><p className="mt-1 text-[11px] text-slate-400">{new Date(r.created_at).toLocaleString("ar-LY")}</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(r.status==="pending"?"bg-amber-50 text-amber-700":r.status==="approved"?"bg-emerald-50 text-emerald-700":r.status==="cancelled"?"bg-slate-100 text-slate-600":"bg-rose-50 text-rose-700")}>{r.status==="pending"?"بانتظار المراجعة":r.status==="approved"?"مقبول":r.status==="cancelled"?"أُلغي مع طلب الطبيب":"مرفوض"}</span></div>
        {receiptUrls[r.receipt_path]?<a href={receiptUrls[r.receipt_path]} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-teal-700"><FileText size={15}/>عرض إثبات الدفع</a>:<p className="mt-3 text-xs text-rose-600">تعذر إنشاء رابط مؤقت للإيصال.</p>}
        {r.status==="pending"&&<><textarea rows={2} value={note[r.id]||""} onChange={e=>setNote(v=>({...v,[r.id]:e.target.value}))} placeholder="ملاحظة للعيادة (اختياري أو سبب الرفض)" className={field+" mt-3"}/><div className="mt-3 flex flex-wrap gap-2"><button disabled={!!busy} onClick={()=>void review(r,true)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-black text-white disabled:opacity-40"><CheckCircle2 size={15}/>تأكيد الدفع وتفعيل الاشتراك</button><button disabled={!!busy} onClick={()=>void review(r,false)} className="inline-flex items-center gap-2 rounded-lg bg-rose-50 px-4 py-2 text-xs font-black text-rose-700 disabled:opacity-40"><XCircle size={15}/>رفض الطلب</button></div></>}
      </article>)}</div>}
    </section>
    <section className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="mb-3 font-black">الاشتراكات المسجلة</h3>{subscriptions.length===0?<p className="text-sm text-slate-500">لا توجد اشتراكات مفعلة حتى الآن.</p>:<div className="space-y-2">{subscriptions.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm"><span className="font-bold">{clinicName(s.clinic_id)} · {planName(s.plan_id)}</span><span className="text-xs text-slate-500">{s.status==="active"?"نشط":s.status==="expired"?"منتهي":"موقوف"} · {s.ends_at?new Date(s.ends_at).toLocaleDateString("ar-LY"):"لم يحدد تاريخ الانتهاء"}</span></div>)}</div>}</section>
    {(error||message)&&<div role={error?"alert":"status"} className={"rounded-xl p-3 text-sm font-bold "+(error?"bg-rose-50 text-rose-700":"bg-emerald-50 text-emerald-700")}>{error||message}</div>}
  </div>;
}
