import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MessageSquare, Send, RefreshCw, CheckCircle2, Trash2 } from "lucide-react";
import ConfirmationDialog from "./ConfirmationDialog";
import { supabase } from "../lib/supabase";
import { useLocation } from "react-router-dom";

type Ticket={id:string;created_by:string;created_role:string;subject:string;category:string;description:string;status:string;created_at:string};
type Reply={id:string;ticket_id:string;sender_id:string;sender_role:string;body:string;created_at:string};
const labels:Record<string,string>={open:"مفتوحة",in_progress:"قيد المراجعة",resolved:"تم الحل",closed:"مغلقة"};
export default function AdminSupportTickets(){
 const location=useLocation();
 const initialTicketId=new URLSearchParams(location.search).get("ticket_id");
 const [tickets,setTickets]=useState<Ticket[]>([]);const [selected,setSelected]=useState<Ticket|null>(null);const [replies,setReplies]=useState<Reply[]>([]);
 const [reply,setReply]=useState("");const [status,setStatus]=useState("open");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [success,setSuccess]=useState("");const [deleteTarget,setDeleteTarget]=useState<Ticket|null>(null);
 const load=useCallback(async()=>{const {data,error:e}=await supabase.from("support_tickets").select("id,created_by,created_role,subject,category,description,status,created_at").order("created_at",{ascending:false}).limit(100);if(e)setError("تعذر تحميل البلاغات: "+e.message);else setTickets((data||[]) as Ticket[]);},[]);
 async function openTicket(ticket:Ticket){
  setSelected(ticket);setStatus(ticket.status);setSuccess("");setError("");
  const {data:auth}=await supabase.auth.getUser();
  const currentUserId=auth.user?.id;
  if(!currentUserId)return;
  const {error:e}=await supabase.from("notifications").delete()
   .eq("user_id",currentUserId).like("type","support_ticket%")
   .filter("metadata->>ticket_id","eq",ticket.id);
  if(e)setError("فُتحت التذكرة، لكن تعذر تصفير إشعارها: "+e.message);
 }
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(!tickets.length)return;const next=selected?tickets.find(x=>x.id===selected.id):initialTicketId?tickets.find(x=>x.id===initialTicketId):null;if(next&&next.id!==selected?.id){setSelected(next);setStatus(next.status);}else if(next&&next.status!==status)setStatus(next.status);},[tickets,initialTicketId,selected,status]);
 useEffect(()=>{const ch=supabase.channel("admin-support-ticket-inbox")
   .on("postgres_changes",{event:"*",schema:"public",table:"support_tickets"},()=>{void load();})
   .on("postgres_changes",{event:"*",schema:"public",table:"support_ticket_replies"},()=>{void load();})
   .subscribe();return()=>{void supabase.removeChannel(ch);};},[load]);
 useEffect(()=>{if(!selected)return;let active=true;void supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at").then(({data,error:e})=>{if(!active)return;if(e)setError(e.message);else setReplies((data||[]) as Reply[]);});const ch=supabase.channel("admin-ticket-"+selected.id).on("postgres_changes",{event:"*",schema:"public",table:"support_ticket_replies",filter:"ticket_id=eq."+selected.id},()=>{void supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at").then(({data})=>{if(active)setReplies((data||[]) as Reply[]);});}).subscribe();return()=>{active=false;void supabase.removeChannel(ch);};},[selected]);
 async function sendReply(e:FormEvent){e.preventDefault();if(!selected||!reply.trim()||busy)return;setBusy(true);setError("");const {data:auth}=await supabase.auth.getUser();const {error:e1}=await supabase.from("support_ticket_replies").insert({ticket_id:selected.id,sender_id:auth.user?.id,sender_role:"admin",body:reply.trim()});if(e1)setError("تعذر إرسال الرد: "+e1.message);else{setReply("");const {data}=await supabase.from("support_ticket_replies").select("id,ticket_id,sender_id,sender_role,body,created_at").eq("ticket_id",selected.id).order("created_at");setReplies((data||[]) as Reply[]);setSuccess("تم إرسال الرد وسيصل إشعار لصاحب التذكرة.");}setBusy(false);}
 async function updateStatus(){if(!selected||busy)return;setBusy(true);setError("");const {error:e}=await supabase.from("support_tickets").update({status,updated_at:new Date().toISOString(),closed_at:["resolved","closed"].includes(status)?new Date().toISOString():null}).eq("id",selected.id);if(e)setError("تعذر تحديث حالة التذكرة: "+e.message);else{setSuccess("تم تحديث حالة التذكرة.");await load();}setBusy(false);}
 async function deleteTicket(){
  const target=deleteTarget;
  if(!target||busy)return;
  setBusy(true);setError("");
  const {data,error:e}=await supabase.from("support_tickets").delete().eq("id",target.id).select("id").maybeSingle();
  if(e)setError("تعذر حذف التذكرة: "+e.message);
  else if(!data)setError("لم يتم العثور على التذكرة أو لا تملك صلاحية حذفها.");
  else{
   setTickets(current=>current.filter(t=>t.id!==target.id));
   if(selected?.id===target.id){setSelected(null);setReplies([]);}
   setDeleteTarget(null);
   setSuccess("تم حذف التذكرة وجميع الردود المرتبطة بها.");
  }
  setBusy(false);
 }
 return <><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
  <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="font-black">بلاغات المساعدة ({tickets.length})</h3><button onClick={()=>void load()} className="rounded-lg border p-2 text-slate-600"><RefreshCw size={16}/></button></div>
  {tickets.map(t=><div key={t.id} className="flex items-stretch gap-2">
    <button onClick={()=>void openTicket(t)} className={"min-w-0 flex-1 rounded-xl border p-4 text-right "+(selected?.id===t.id?"border-teal-500 bg-teal-50":"border-slate-200 bg-white")}>
      <div className="flex items-center justify-between gap-2"><b className="truncate">{t.subject}</b><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{labels[t.status]||t.status}</span></div>
      <p className="mt-1 text-xs text-slate-500">{t.created_role==="dentist"?"طبيب":"مريض"} · {t.category} · {new Date(t.created_at).toLocaleString("ar-LY")}</p>
      <small className="mt-1 block text-slate-400">رقم التذكرة: {t.id.slice(0,8)}</small>
    </button>
    <button type="button" onClick={()=>{setDeleteTarget(t);setError("");setSuccess("");}} aria-label="حذف التذكرة" title="حذف التذكرة" className="flex w-11 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100">
      <Trash2 size={17}/>
    </button>
  </div>)}
  {!tickets.length&&<p className="rounded-xl bg-white p-8 text-center text-sm text-slate-400">لا توجد تذاكر حالياً.</p>}</section>
  <section className="min-h-80 rounded-2xl border border-slate-200 bg-white p-4">
  {!selected?<div className="flex h-full min-h-64 flex-col items-center justify-center text-center text-slate-400"><MessageSquare size={34}/><p className="mt-3 text-sm">اختر بلاغاً لعرض التفاصيل والرد عليه.</p></div>:<>
   <div className="border-b pb-3"><div className="flex items-start justify-between gap-2"><div><h3 className="font-black">{selected.subject}</h3><p className="mt-1 text-xs text-slate-500">المستخدم: {selected.created_by} · {selected.created_role==="dentist"?"طبيب":"مريض"}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{labels[selected.status]||selected.status}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">{selected.description}</p></div>
   <div className="max-h-72 space-y-3 overflow-y-auto py-4">{replies.map(r=><div key={r.id} className={"rounded-xl p-3 text-sm "+(r.sender_role==="admin"?"bg-teal-50":"bg-slate-100")}><b className="mb-1 block text-[10px] text-slate-500">{r.sender_role==="admin"?"إدارة المنصة":"صاحب التذكرة"}</b><p className="whitespace-pre-wrap leading-6">{r.body}</p><small className="mt-2 block text-[10px] text-slate-400">{new Date(r.created_at).toLocaleString("ar-LY")}</small></div>)}</div>
   {error&&<p className="my-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}{success&&<p className="my-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{success}</p>}
   <form onSubmit={sendReply} className="flex gap-2"><input value={reply} onChange={e=>setReply(e.target.value)} maxLength={5000} placeholder="اكتب رد الإدارة..." className="min-w-0 flex-1 rounded-xl border p-3 text-sm"/><button disabled={busy||!reply.trim()} className="rounded-xl bg-teal-800 px-4 text-white disabled:opacity-40"><Send size={17}/></button></form>
   <div className="mt-3 flex flex-wrap items-center gap-2"><select value={status} onChange={e=>setStatus(e.target.value)} className="min-w-0 flex-1 rounded-xl border p-2 text-sm"><option value="open">مفتوحة</option><option value="in_progress">قيد المراجعة</option><option value="resolved">تم الحل</option><option value="closed">مغلقة</option></select><button onClick={()=>void updateStatus()} disabled={busy||status===selected.status} className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800"><CheckCircle2 size={15}/> حفظ الحالة</button></div>
  </>}</section>
 </div>
  <ConfirmationDialog open={!!deleteTarget} title="حذف تذكرة الدعم؟" message="سيتم حذف التذكرة وجميع الردود المرتبطة بها نهائياً. لا يمكن التراجع عن هذا الإجراء." confirmLabel="حذف التذكرة" tone="danger" busy={busy} onConfirm={()=>void deleteTicket()} onCancel={()=>setDeleteTarget(null)}/>
 </>;
}
