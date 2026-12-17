import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Flag, RefreshCw, ShieldCheck, Image as ImageIcon } from "lucide-react";

type Report = {
  id: string;
  appointment_id: string;
  message_id: string | null;
  reporter_user_id: string;
  reported_user_id: string;
  reason: string;
  details: string | null;
  status: "pending" | "reviewed" | "actioned" | "dismissed";
  created_at: string;
};
type ChatMessage = { id: string; content: string | null; image_path: string | null; created_at: string };
type UserProfile = { id: string; full_name: string | null; role: string };

const statusLabel: Record<Report["status"], string> = {
  pending: "بانتظار المراجعة",
  reviewed: "تمت المراجعة",
  actioned: "تم اتخاذ إجراء",
  dismissed: "تم إغلاق البلاغ",
};

export default function AdminChatReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [messages, setMessages] = useState<Record<string, ChatMessage>>({});
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setError("تعذر التحقق من صلاحية المدير."); setLoading(false); return; }
    const { data, error: loadError } = await supabase.from("chat_reports")
      .select("id,appointment_id,message_id,reporter_user_id,reported_user_id,reason,details,status,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (loadError) { setError("تعذر تحميل بلاغات الدردشة: " + loadError.message); setLoading(false); return; }
    const rows = (data || []) as Report[];
    setReports(rows);
    const messageIds = [...new Set(rows.map(row => row.message_id).filter((id): id is string => !!id))];
    const userIds = [...new Set(rows.flatMap(row => [row.reporter_user_id, row.reported_user_id]))];
    const [messageResult, profileResult] = await Promise.all([
      messageIds.length ? supabase.from("appointment_messages").select("id,content,image_path,created_at").in("id", messageIds) : Promise.resolve({ data: [], error: null }),
      userIds.length ? supabase.from("profiles").select("id,full_name,role").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (messageResult.error) setError("تم تحميل البلاغات لكن تعذر عرض الرسائل المبلّغ عنها.");
    const messageRows = (messageResult.data || []) as ChatMessage[];
    setMessages(Object.fromEntries(messageRows.map(item => [item.id, item])));
    const signedImages = await Promise.all(messageRows.filter(item => item.image_path).map(async item => {
      const { data: signed } = await supabase.storage.from("dental-chat-images").createSignedUrl(item.image_path as string, 5 * 60);
      return [item.id, signed?.signedUrl || ""] as const;
    }));
    setImageUrls(Object.fromEntries(signedImages));
    setProfiles(Object.fromEntries(((profileResult.data || []) as UserProfile[]).map(item => [item.id, item])));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function setStatus(report: Report, status: Report["status"]) {
    if (busyId) return;
    setBusyId(report.id); setError(""); setSuccess("");
    const { data: auth } = await supabase.auth.getUser();
    const { error: updateError } = await supabase.from("chat_reports").update({
      status, reviewed_at: new Date().toISOString(), reviewed_by: auth.user?.id || null,
    }).eq("id", report.id);
    if (updateError) setError("تعذر تحديث حالة البلاغ: " + updateError.message);
    else { setReports(current => current.map(row => row.id === report.id ? { ...row, status } : row)); setSuccess("تم تحديث حالة البلاغ."); }
    setBusyId("");
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-700"><Flag size={21}/></span><div><h2 className="font-black text-slate-900">بلاغات محادثات المرضى والأطباء</h2><p className="mt-1 text-xs text-slate-500">تظهر هنا الرسائل التي أبلغ عنها أحد طرفي الموعد فقط.</p></div></div>
      <button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-50"><RefreshCw size={15}/> تحديث</button>
    </div>
    {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {success&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{success}</div>}
    {loading?<div className="rounded-2xl bg-white p-10 text-center text-slate-500">جارٍ تحميل البلاغات...</div>:reports.length===0?<div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center"><ShieldCheck size={32} className="mx-auto text-emerald-600"/><p className="mt-3 font-bold text-slate-700">لا توجد بلاغات دردشة حالياً</p><p className="mt-1 text-xs text-slate-500">ستظهر البلاغات الجديدة هنا تلقائياً بعد تحديث الصفحة أو الضغط على تحديث.</p></div>:
      reports.map(report=>{const message=report.message_id?messages[report.message_id]:null;const reporter=profiles[report.reporter_user_id];const reported=profiles[report.reported_user_id];return <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-black text-slate-900">{report.reason}</h3><span className={"rounded-full px-3 py-1 text-[10px] font-black "+(report.status==="pending"?"bg-amber-50 text-amber-800":report.status==="actioned"?"bg-rose-50 text-rose-700":"bg-slate-100 text-slate-600")}>{statusLabel[report.status]}</span></div><p className="mt-2 text-xs text-slate-500">المبلّغ: <b>{reporter?.full_name||report.reporter_user_id.slice(0,8)}</b> ({reporter?.role==="dentist"?"طبيب":"مريض"}) · الطرف المُبلّغ عنه: <b>{reported?.full_name||report.reported_user_id.slice(0,8)}</b></p><p className="mt-1 text-[10px] text-slate-400">{new Date(report.created_at).toLocaleString("ar-LY")} · رقم الموعد {report.appointment_id.slice(0,8)}</p></div></div>
        {report.details&&<p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{report.details}</p>}
        {report.message_id&&<div className="mt-3 rounded-xl border border-rose-100 bg-rose-50/50 p-3"><p className="mb-2 text-[10px] font-black text-rose-700">الرسالة محل البلاغ</p>{message?.content?<p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{message.content}</p>:<p className="text-xs text-slate-500">لا يوجد نص محفوظ للرسالة.</p>}{message?.image_path&&imageUrls[message.id]&&<a href={imageUrls[message.id]} target="_blank" rel="noreferrer" className="mt-3 block"><img src={imageUrls[message.id]} alt="الصورة التي تم الإبلاغ عنها" className="max-h-72 max-w-full rounded-xl border border-rose-200 object-contain"/><span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-700"><ImageIcon size={13}/> صورة مبلّغ عنها — عرض خاص بالإدارة</span></a>}{message?.image_path&&!imageUrls[message.id]&&<p className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-600"><ImageIcon size={15}/> تعذر إنشاء رابط آمن للصورة المبلّغ عنها.</p>}</div>}
        <div className="mt-4 flex flex-wrap gap-2"><button disabled={busyId===report.id||report.status==="reviewed"} onClick={()=>void setStatus(report,"reviewed")} className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-40">تمت المراجعة</button><button disabled={busyId===report.id||report.status==="actioned"} onClick={()=>void setStatus(report,"actioned")} className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">تم اتخاذ إجراء</button><button disabled={busyId===report.id||report.status==="dismissed"} onClick={()=>void setStatus(report,"dismissed")} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-40">إغلاق البلاغ</button></div>
      </article>})}
  </section>;
}
