import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, ImagePlus, Loader2, Send, ShieldCheck, Flag, AlertTriangle } from "lucide-react";
import { supabase } from "../lib/supabase";

type Appointment = {
  id: string;
  appointment_date: string;
  appointment_time: string;
  status: string | null;
  patient_id: string;
  dentist_id: string;
};
type Message = {
  id: string;
  appointment_id: string;
  sender_id: string;
  content: string | null;
  image_path: string | null;
  created_at: string;
};

const BUCKET = "dental-chat-images";
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function AppointmentChat() {
  const { appointmentId = "" } = useParams();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [userId, setUserId] = useState("");
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [reportedUserId, setReportedUserId] = useState("");
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportReason, setReportReason] = useState("محتوى غير لائق");
  const [reportDetails, setReportDetails] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportSuccess, setReportSuccess] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const canSend = !!appointment && appointment.status !== "rejected";

  const loadMessages = useCallback(async () => {
    if (!appointmentId) return;
    const { data, error: loadError } = await supabase
      .from("appointment_messages")
      .select("id,appointment_id,sender_id,content,image_path,created_at")
      .eq("appointment_id", appointmentId)
      .order("created_at", { ascending: true });
    if (loadError) {
      setError("تعذر تحميل المحادثة. تأكد من أنك أحد طرفي هذا الموعد.");
      return;
    }
    const rows = (data || []) as Message[];
    setMessages(rows);
    const paths = rows.filter((row) => row.image_path).map((row) => row.image_path as string);
    const pairs = await Promise.all(paths.map(async (path) => {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
      return signed?.signedUrl ? [path, signed.signedUrl] as const : null;
    }));
    setImageUrls(Object.fromEntries(pairs.filter((item): item is readonly [string, string] => !!item)));
  }, [appointmentId]);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      navigate("/login", { replace: true });
      return;
    }
    setUserId(auth.user.id);
    const { data, error: appointmentError } = await supabase
      .from("appointments")
      .select("id,appointment_date,appointment_time,status,patient_id,dentist_id")
      .eq("id", appointmentId)
      .maybeSingle();
    if (appointmentError || !data) {
      setError("هذا الموعد غير متاح لهذا الحساب.");
      setLoading(false);
      return;
    }
    setAppointment(data as Appointment);
    const { data: dentist } = await supabase.from("dentists").select("user_id").eq("id", data.dentist_id).maybeSingle();
    setReportedUserId(data.patient_id === auth.user.id ? (dentist?.user_id || "") : data.patient_id);
    await loadMessages();
    setLoading(false);
  }, [appointmentId, loadMessages, navigate]);

  useEffect(() => { void loadPage(); }, [loadPage]);

  useEffect(() => {
    if (!appointmentId) return;
    const channel = supabase.channel("appointment-chat-" + appointmentId)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "appointment_messages",
        filter: "appointment_id=eq." + appointmentId,
      }, () => { void loadMessages(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [appointmentId, loadMessages]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  function chooseImage(file?: File) {
    setError("");
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("الصيغ المسموحة هي JPG وPNG وWebP فقط.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError("حجم الصورة أكبر من 10 ميغابايت.");
      return;
    }
    setSelectedImage(file);
  }

  async function submitReport(event: FormEvent) {
    event.preventDefault();
    if (!appointment || !reportedUserId || reportBusy) return;
    setReportBusy(true); setError(""); setReportSuccess("");
    const { error: reportError } = await supabase.from("chat_reports").insert({
      appointment_id: appointment.id, message_id: reportMessageId,
      reporter_user_id: userId, reported_user_id: reportedUserId,
      reason: reportReason, details: reportDetails.trim() || null,
    });
    if (reportError) setError("تعذر إرسال البلاغ. حاول مرة أخرى أو تواصل مع الدعم.");
    else { setReportSuccess("تم إرسال البلاغ بسرية إلى إدارة Dental World لمراجعته."); setReportMessageId(null); setReportDialogOpen(false); setReportDetails(""); }
    setReportBusy(false);
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && !selectedImage) || !canSend || sending) return;
    setSending(true);
    setError("");
    let imagePath: string | null = null;
    if (selectedImage) {
      const extension = selectedImage.type === "image/png" ? "png" : selectedImage.type === "image/webp" ? "webp" : "jpg";
      imagePath = appointmentId + "/" + userId + "/" + crypto.randomUUID() + "." + extension;
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(imagePath, selectedImage, {
        contentType: selectedImage.type, cacheControl: "3600", upsert: false,
      });
      if (uploadError) {
        setError("تعذر رفع الصورة: " + uploadError.message);
        setSending(false);
        return;
      }
    }
    const { error: insertError } = await supabase.from("appointment_messages").insert({
      appointment_id: appointmentId,
      sender_id: userId,
      content: text || null,
      image_path: imagePath,
    });
    if (insertError) {
      if (imagePath) await supabase.storage.from(BUCKET).remove([imagePath]);
      setError("تعذر إرسال الرسالة: " + insertError.message);
    } else {
      setDraft("");
      setSelectedImage(null);
      if (fileInput.current) fileInput.current.value = "";
      await loadMessages();
    }
    setSending(false);
  }

  return (
    <main dir="rtl" className="min-h-screen bg-[#f3f8f8] text-slate-800 chat-page">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 text-teal-800"><span className="text-2xl">🦷</span><span><b className="block">Dental World</b><small className="text-xs text-slate-500">محادثة الموعد</small></span></Link>
          <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold"><ArrowRight size={16}/> رجوع</button>
        </div>
      </header>
      <div className="mx-auto flex max-w-4xl flex-col px-3 py-5 sm:px-5">
        <section className="mb-4 rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">💬</span><div><h1 className="font-black">المحادثة الخاصة</h1><p className="mt-1 text-xs text-slate-500">{appointment ? new Date(appointment.appointment_date + "T12:00:00").toLocaleDateString("ar-LY") + " · " + appointment.appointment_time.slice(0,5) : "جاري تحميل الموعد..."}</p></div></div>
          <p className="mt-3 flex items-center gap-2 text-xs leading-5 text-emerald-700"><ShieldCheck size={15}/> هذه المحادثة خاصة بالمريض والطبيب المرتبطين بهذا الحجز فقط.</p><button type="button" onClick={() => { setReportMessageId(null); setReportDialogOpen(true); setReportSuccess(""); }} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100"><Flag size={14}/> إبلاغ الإدارة عن مشكلة في المحادثة</button>
        </section>
        <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><AlertTriangle size={20}/></span><div><h2 className="font-black text-amber-950">تنبيه وإرشادات استخدام الدردشة</h2><p className="mt-1 text-xs leading-6 text-amber-900">حفاظاً على بيئة طبية آمنة ومحترمة، يُمنع إرسال الصور العارية أو الإباحية أو أي محتوى فاحش، كما يُمنع التحرش أو الإساءة أو التهديد. يرجى استخدام المحادثة للأغراض الطبية المتعلقة بالخدمة. ولحماية حق المريض والطبيب وضمان توثيق الحجز، لا تشارك أرقام الهاتف أو روابط التواصل الخارجي لإتمام الخدمة خارج Dental World؛ أرسل طلب الحجز وتابع تأكيده من خلال المنصة. مخالفة هذه القواعد قد تؤدي إلى حظر الحساب أو إيقافه نهائياً.</p><p className="mt-2 text-[11px] font-bold text-amber-800">يمكنك الإبلاغ عن أي رسالة أو صورة مخالفة باستخدام زر «إبلاغ» بجانبها، وستصل إلى الإدارة للمراجعة.</p></div></div></section>
        {reportSuccess && <div role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{reportSuccess}</div>}
        {error && <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        <section className="flex min-h-[52vh] flex-col rounded-2xl border bg-white shadow-sm">
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {loading ? <div className="py-16 text-center text-slate-400"><Loader2 className="mx-auto mb-2 animate-spin"/>جاري تحميل المحادثة...</div> : messages.length === 0 ? <div className="py-16 text-center"><div className="text-4xl">💬</div><p className="mt-3 font-bold text-slate-700">ابدأ المحادثة</p><p className="mt-1 text-sm text-slate-500">يمكنك إرسال استفسار أو صورة للأسنان للطبيب.</p></div> : messages.map((item) => {
              const mine = item.sender_id === userId;
              return <div key={item.id} className={"flex " + (mine ? "justify-start" : "justify-end")}>
                <article className={"max-w-[85%] rounded-2xl px-4 py-3 " + (mine ? "rounded-br-sm bg-teal-700 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800")}>
                  {item.content && <p className="whitespace-pre-wrap break-words text-sm leading-6">{item.content}</p>}
                  {item.image_path && imageUrls[item.image_path] && <a href={imageUrls[item.image_path]} target="_blank" rel="noreferrer"><img src={imageUrls[item.image_path]} alt="صورة مرفقة بالمحادثة" className="mt-2 max-h-64 rounded-xl object-contain"/></a>}
                  {item.image_path && !imageUrls[item.image_path] && <p className="mt-2 text-xs opacity-70">تعذر عرض الصورة</p>}
                  <div className="mt-2 flex items-center justify-between gap-3"><time className={"block text-[10px] " + (mine ? "text-teal-100" : "text-slate-400")}>{new Date(item.created_at).toLocaleString("ar-LY", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}</time>{!mine && <button type="button" onClick={()=>{setReportMessageId(item.id);setReportDialogOpen(true);setReportSuccess("");}} className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:underline" title="إبلاغ عن هذه الرسالة"><Flag size={12}/> إبلاغ</button>}</div>
                </article>
              </div>;
            })}
            <div ref={bottomRef}/>
          </div>
          {appointment?.status === "cancelled" && <p className="border-t bg-amber-50 p-3 text-center text-sm text-amber-800">هذا الحجز ملغى. يمكنك استخدام المحادثة للتنسيق مع الطرف الآخر بشأن موعد جديد، لكن لن يُعاد تفعيل الحجز الملغى.</p>}{!canSend && appointment && <p className="border-t bg-amber-50 p-3 text-center text-sm text-amber-800">المراسلة مغلقة لأن طلب الحجز مرفوض.</p>}
          <form onSubmit={(event) => void sendMessage(event)} className="border-t p-3">
            {selectedImage && <div className="mb-2 flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-800"><span className="truncate">{selectedImage.name}</span><button type="button" onClick={() => { setSelectedImage(null); if (fileInput.current) fileInput.current.value = ""; }} className="font-bold">إزالة</button></div>}
            <div className="flex items-end gap-2">
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => chooseImage(event.target.files?.[0])}/>
              <button type="button" disabled={!canSend || sending} onClick={() => fileInput.current?.click()} aria-label="إرفاق صورة" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-teal-700 disabled:opacity-40"><ImagePlus size={20}/></button>
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!canSend || sending} maxLength={4000} rows={2} placeholder="اكتب رسالتك للطبيب..." className="min-h-11 flex-1 resize-y rounded-xl border p-3 text-sm outline-none focus:border-teal-600 disabled:bg-slate-100"/>
              <button type="submit" disabled={!canSend || sending || (!draft.trim() && !selectedImage)} className="flex h-11 items-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white disabled:opacity-40">{sending ? <Loader2 size={17} className="animate-spin"/> : <Send size={17}/>}<span className="hidden sm:inline">إرسال</span></button>
            </div>
            <p className="mt-2 text-[10px] text-slate-400">صور JPG وPNG وWebP فقط، بحد أقصى 10 ميغابايت للصورة.</p>
          </form>
        </section>
      </div>
        {reportDialogOpen && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="chat-report-title">
          <form onSubmit={(event)=>void submitReport(event)} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center gap-2"><Flag className="text-rose-600"/><h2 id="chat-report-title" className="text-lg font-black text-slate-900">{reportMessageId ? "الإبلاغ عن رسالة" : "الإبلاغ عن مشكلة في المحادثة"}</h2></div>
            <p className="mt-2 text-sm leading-6 text-slate-500">سيصل البلاغ إلى إدارة المنصة بسرية. لا ترسل بلاغاً كيدياً.</p>
            <label className="mt-4 block text-sm font-bold text-slate-700">سبب البلاغ
              <select value={reportReason} onChange={event=>setReportReason(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3">
                <option>محتوى غير لائق</option><option>صور عارية أو إباحية</option><option>تحرش أو إساءة</option><option>تهديد</option><option>رسائل غير متعلقة بالخدمة الطبية</option><option>سبب آخر</option>
              </select>
            </label>
            <label className="mt-3 block text-sm font-bold text-slate-700">تفاصيل إضافية (اختياري)
              <textarea value={reportDetails} onChange={event=>setReportDetails(event.target.value)} maxLength={1500} rows={3} placeholder="اكتب تفاصيل تساعد الإدارة على المراجعة..." className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-sm"/>
            </label>
            <div className="mt-4 flex gap-2"><button type="submit" disabled={reportBusy || !reportedUserId} className="flex-1 rounded-xl bg-rose-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50">{reportBusy?"جارٍ الإرسال...":"إرسال البلاغ"}</button><button type="button" disabled={reportBusy} onClick={()=>{setReportMessageId(null);setReportDialogOpen(false);}} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600">إلغاء</button></div>
          </form>
        </div>}
    </main>
  );
}
