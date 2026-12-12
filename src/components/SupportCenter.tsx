import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LifeBuoy, Send, X, MessageCircle, ChevronDown } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useLocation } from "react-router-dom";

type Ticket = { id:string; subject:string; category:string; description:string; status:string; created_at:string };
type Reply = { id:string; ticket_id:string; sender_id:string; sender_role:string; body:string; created_at:string };

const statusText:Record<string,string>={open:"مفتوحة",in_progress:"قيد المراجعة",resolved:"تم الحل",closed:"مغلقة"};

export default function SupportCenter({ role, initialTicketId }:{role:"patient"|"dentist"; initialTicketId?: string | null}) {
  const location=useLocation();
  const [opened,setOpened]=useState(Boolean(initialTicketId));
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [selected,setSelected]=useState<Ticket|null>(null);
  const [replies,setReplies]=useState<Reply[]>([]);
  const [subject,setSubject]=useState("");
  const [category,setCategory]=useState("general");
  const [description,setDescription]=useState("");
  const [reply,setReply]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  const load=useCallback(async()=>{
    const {data,error:e}=await supabase.from("support_tickets").select("id,subject,category,description,status,created_at").order("created_at",{ascending:false}).limit(30);
    if(e)setError("تعذر تحميل تذاكر الدعم: "+e.message); else { const rows=(data||[]) as Ticket[]; setTickets(rows); setSelected(current=>current?rows.find(row=>row.id===current.id)||current:(initialTicketId?rows.find(row=>row.id===initialTicketId)||null:null)); }
  },[initialTicketId]);
  useEffect(()=>{if(initialTicketId){setOpened(true);void load();}},[initialTicketId,load]);
  useEffect(()=>{if(opened)void load();},[opened,load]);
  useEffect(()=>{if(!opened)return;let active=true;let channel:ReturnType<typeof supabase.channel>|null=null;
    void supabase.auth.getUser().then(({data})=>{if(!active||!data.user)return;channel=supabase.channel("my-support-tickets-"+data.user.id)
      .on("postgres_changes",{event:"*",schema:"public",table:"support_tickets",filter:"created_by=eq."+data.user.id},()=>{void load();})
      .subscribe();});
    return()=>{active=false;if(channel)void supabase.removeChannel(channel);};
  },[opened,load]);
  useEffect(()=>{if(!selected){setReplies([]);return;}
    let active=true;
    void supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at").then(({data,error:e})=>{if(!active)return;if(e)setError("تعذر تحميل الردود: "+e.message);else setReplies((data||[]) as Reply[]);});
    const channel=supabase.channel("support-ticket-"+selected.id).on("postgres_changes",{event:"*",schema:"public",table:"support_ticket_replies",filter:"ticket_id=eq."+selected.id},()=>{void supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at").then(({data})=>{if(active)setReplies((data||[]) as Reply[]);});}).subscribe();
    return()=>{active=false;void supabase.removeChannel(channel);};
  },[selected]);

  async function createTicket(e:FormEvent){
    e.preventDefault();if(busy)return;setBusy(true);setError("");setSuccess("");
    const {data:auth}=await supabase.auth.getUser();
    if(!auth.user){setError("انتهت جلسة الدخول.");setBusy(false);return;}
    const {data,error:e1}=await supabase.from("support_tickets").insert({created_by:auth.user.id,created_role:role,subject:subject.trim(),category,description:description.trim()}).select("id,subject,category,description,status,created_at").single();
    if(e1)setError("تعذر إرسال التذكرة: "+e1.message);
    else{setTickets(current=>[data as Ticket,...current]);setSubject("");setDescription("");setSelected(data as Ticket);setSuccess("تم إرسال التذكرة إلى إدارة المنصة.");}
    setBusy(false);
  }
  async function sendReply(e:FormEvent){
    e.preventDefault();if(!selected||!reply.trim()||busy)return;setBusy(true);setError("");
    const {data:auth}=await supabase.auth.getUser();
    const {error:e1}=await supabase.from("support_ticket_replies").insert({ticket_id:selected.id,sender_id:auth.user?.id,sender_role:role,body:reply.trim()});
    if(e1)setError("تعذر إرسال الرد: "+e1.message);
    else{setReply("");const {data}=await supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at");setReplies((data||[]) as Reply[]);}
    setBusy(false);
  }
  return <div className="fixed bottom-4 left-4 z-[80]">
    <button onClick={()=>{setOpened(v=>!v);setError("");setSuccess("");}} className="flex items-center gap-2 rounded-full bg-teal-800 px-4 py-3 text-sm font-black text-white shadow-xl hover:bg-teal-900"><LifeBuoy size={18}/><span>المساعدة والإبلاغ</span></button>
    {opened&&<section dir="rtl" className="absolute bottom-14 left-0 flex max-h-[min(78vh,650px)] w-[min(94vw,390px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <header className="flex items-center justify-between bg-teal-900 px-4 py-3 text-white"><div><b>مركز المساعدة</b><p className="text-[11px] text-teal-100">تواصل مباشرة مع إدارة Dental World</p></div><button onClick={()=>setOpened(false)} aria-label="إغلاق"><X/></button></header>
      <div className="flex gap-2 overflow-x-auto border-b p-3">{tickets.map(t=><button key={t.id} onClick={()=>setSelected(t)} className={"shrink-0 rounded-xl border px-3 py-2 text-right text-xs "+(selected?.id===t.id?"border-teal-500 bg-teal-50":"border-slate-200")}><b className="block max-w-36 truncate">{t.subject}</b><span className="text-slate-500">{statusText[t.status]||t.status}</span></button>)}</div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {error&&<p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
        {success&&<p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{success}</p>}
        {selected?<><div className="rounded-xl bg-slate-50 p-3"><b className="text-sm">{selected.subject}</b><p className="mt-1 text-xs leading-6 text-slate-600">{selected.description}</p><span className="mt-2 inline-block text-[11px] font-bold text-teal-800">{statusText[selected.status]||selected.status}</span></div>
          {replies.map(r=><div key={r.id} className={"max-w-[90%] rounded-xl p-3 text-sm "+(r.sender_role==="admin"?"ml-auto bg-teal-50":"mr-auto bg-slate-100")}><span className="mb-1 block text-[10px] font-black text-slate-500">{r.sender_role==="admin"?"إدارة المنصة":"أنت"}</span><p className="whitespace-pre-wrap leading-6">{r.body}</p></div>)}
          {selected.status!=="resolved"&&selected.status!=="closed"&&<form onSubmit={sendReply} className="flex gap-2"><input value={reply} onChange={e=>setReply(e.target.value)} maxLength={5000} placeholder="اكتب ردك..." className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm"/><button disabled={busy||!reply.trim()} className="rounded-xl bg-teal-800 px-3 text-white disabled:opacity-40"><Send size={17}/></button></form>}
          <button onClick={()=>setSelected(null)} className="text-xs font-bold text-teal-700">إنشاء تذكرة جديدة</button>
        </>:<form onSubmit={createTicket} className="space-y-3">
          <label className="block text-xs font-bold text-slate-600">نوع البلاغ<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm"><option value="general">مساعدة عامة</option><option value="technical">مشكلة تقنية</option><option value="booking">مشكلة في الحجز</option><option value="account">مشكلة في الحساب</option><option value="abuse">إبلاغ عن إساءة أو حساب مزعج</option><option value="payment">اشتراك أو دفع</option></select></label>
          <label className="block text-xs font-bold text-slate-600">عنوان المشكلة<input required minLength={4} maxLength={140} value={subject} onChange={e=>setSubject(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm" placeholder="اكتب عنواناً مختصراً"/></label>
          <label className="block text-xs font-bold text-slate-600">التفاصيل<textarea required minLength={10} maxLength={5000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm" placeholder="اشرح المشكلة ومتى حدثت..."/></label>
          <button disabled={busy} className="w-full rounded-xl bg-teal-800 py-3 text-sm font-black text-white disabled:opacity-50">{busy?"جارٍ الإرسال...":"إرسال إلى الإدارة"}</button>
          <p className="text-[10px] leading-5 text-slate-400">ستصلك إشعارات عند رد الإدارة أو تحديث التذكرة.</p>
        </form>}
      </div>
    </section>}
  </div>;
}
