import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, Bell, CalendarDays, CheckCircle2, Clock3, Heart, Star, Archive, Trash2,
  LogOut, MapPin, Search, Settings2, ShieldCheck, Sparkles,
  UserRound, XCircle, ChevronLeft, Stethoscope, Phone, House,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import ConfirmationDialog from "../components/ConfirmationDialog";
import ProfileSettingsMenu from "../components/ProfileSettingsMenu";
import SupportCenter from "../components/SupportCenter";

type Profile = { id: string; full_name: string | null; phone: string | null; role: string; avatar_url?: string | null };
type Appointment = {
  id: string; patient_id: string; dentist_id: string; clinic_id: string;
  appointment_date: string; appointment_time: string; status: string | null;
  notes: string | null; created_at: string | null;
};
type Clinic = { id: string; name: string; city: string; address: string | null };
type Dentist = { id: string; full_name: string; specialty: string | null; clinic_id: string | null };
type Notification = { id: string; title: string; message: string; type: string; appointment_id: string | null; metadata?: Record<string, unknown> | null; is_read: boolean; created_at: string };

const statusInfo: Record<string, { label: string; className: string; icon: typeof Clock3 }> = {
  pending: { label: "بانتظار التأكيد", className: "bg-amber-50 text-amber-700 ring-amber-200", icon: Clock3 },
  confirmed: { label: "تم تأكيد الموعد", className: "bg-emerald-50 text-emerald-700 ring-emerald-200", icon: CheckCircle2 },
  rescheduled: { label: "موعد بديل مقترح من الطبيب", className: "bg-sky-50 text-sky-700 ring-sky-200", icon: CalendarDays },
  completed: { label: "مكتمل", className: "bg-sky-50 text-sky-700 ring-sky-200", icon: CheckCircle2 },
  cancelled: { label: "ملغي", className: "bg-rose-50 text-rose-700 ring-rose-200", icon: XCircle },
  rejected: { label: "مرفوض", className: "bg-rose-50 text-rose-700 ring-rose-200", icon: XCircle },
};

const localDateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const formatDate = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("ar-LY", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});
const formatTime = (value: string) => {
  const [hour, minute] = value.slice(0, 5).split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString("ar-LY", { hour: "numeric", minute: "2-digit" });
};

export default function PatientDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [activeTab, setActiveTab] = useState<"upcoming" | "history">("upcoming");
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([]);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationConfirmation, setNotificationConfirmation] = useState<{ title: string; message: string; confirmLabel: string; action: () => void } | null>(null);
  const [archivedAppointmentIds, setArchivedAppointmentIds] = useState<string[]>([]);
  const [reviewsByAppointment, setReviewsByAppointment] = useState<Record<string, { rating: number; comment: string | null }>>({});
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; comment: string }>>({});
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const [deleteAppointmentTarget, setDeleteAppointmentTarget] = useState<string | null>(null);
  const [showArchivedAppointments, setShowArchivedAppointments] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [cancelAppointmentTarget, setCancelAppointmentTarget] = useState<string | null>(null);
  const [appointmentActionBusy, setAppointmentActionBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadNotifications = useCallback(async (id: string) => {
    const { data, error: loadError } = await supabase.from("notifications")
      .select("id,title,message,type,appointment_id,metadata,is_read,created_at")
      .eq("user_id", id).order("created_at", { ascending: false }).limit(30);
    if (!loadError) { setNotifications((data || []) as Notification[]); setSelectedNotifications(current => current.filter(id => (data || []).some((item: any) => item.id === id))); }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setError("انتهت جلسة الدخول. سجل الدخول مرة أخرى.");
      setLoading(false);
      return;
    }
    const id = auth.user.id;
    setUserId(id);
    const [profileResult, appointmentResult, archiveResult, notificationResult] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,role,avatar_url").eq("id", id).maybeSingle(),
      supabase.from("appointments")
        .select("id,patient_id,dentist_id,clinic_id,appointment_date,appointment_time,status,notes,created_at")
        .eq("patient_id", id).order("appointment_date", { ascending: false }).order("appointment_time", { ascending: false }).limit(100),
      supabase.from("appointment_archives").select("appointment_id").eq("user_id", id),
      supabase.from("notifications").select("id,title,message,type,appointment_id,metadata,is_read,created_at")
        .eq("user_id", id).order("created_at", { ascending: false }).limit(30),
    ]);
    if (profileResult.error) setError("تعذر تحميل الملف الشخصي: " + profileResult.error.message);
    else if (profileResult.data) {
      setProfile(profileResult.data as Profile);
      setNameDraft(profileResult.data.full_name || "");
      setPhoneDraft(profileResult.data.phone || "");
    }
    if (appointmentResult.error) setError("تعذر تحميل الحجوزات: " + appointmentResult.error.message);
    else {
      const rows = (appointmentResult.data || []) as Appointment[];
      setAppointments(rows);
      const completedIds = rows.filter(row => row.status === "completed").map(row => row.id);
      if (completedIds.length) {
        const { data: reviewRows } = await supabase.from("reviews").select("appointment_id,rating,comment").in("appointment_id", completedIds);
        const reviewMap: Record<string, { rating: number; comment: string | null }> = {};
        (reviewRows || []).forEach((review: any) => { if (review.appointment_id) reviewMap[review.appointment_id] = { rating: review.rating, comment: review.comment }; });
        setReviewsByAppointment(reviewMap);
      } else setReviewsByAppointment({});
      if (archiveResult.error) setError("تعذر تحميل الأرشيف: " + archiveResult.error.message);
      else setArchivedAppointmentIds((archiveResult.data || []).map((row: { appointment_id: string }) => row.appointment_id));
      const clinicIds = [...new Set(rows.map((row) => row.clinic_id).filter(Boolean))];
      const confirmedClinicIds = [...new Set(rows.filter(row => ["confirmed", "completed"].includes(row.status || "")).map(row => row.clinic_id).filter(Boolean))];
      const dentistIds = [...new Set(rows.map((row) => row.dentist_id).filter(Boolean))];
      const [clinicResult, dentistResult, addressResult] = await Promise.all([
        clinicIds.length ? supabase.from("clinics").select("id,name,city").in("id", clinicIds) : Promise.resolve({ data: [], error: null }),
        dentistIds.length ? supabase.from("dentists").select("id,full_name,specialty,clinic_id").in("id", dentistIds) : Promise.resolve({ data: [], error: null }),
        confirmedClinicIds.length ? Promise.all(confirmedClinicIds.map(async clinicId => {
          const { data, error } = await supabase.rpc("get_clinic_private_contact", { p_clinic_id: clinicId });
          return !error && data?.[0] ? { id: clinicId, address: data[0].address } : null;
        })) : Promise.resolve([]),
      ]);
      const confirmedAddresses = new Map((addressResult || []).filter((item: { id: string; address: string | null } | null): item is { id: string; address: string | null } => !!item).map((item: { id: string; address: string | null }) => [item.id, item.address]));
      setClinics((clinicResult.data || []).map((item: { id: string; name: string; city: string; }) => ({ ...item, address: confirmedAddresses.get(item.id) || null })) as Clinic[]);
      setDentists((dentistResult.data || []) as Dentist[]);
    }
    if (!notificationResult.error) {
      setNotifications((notificationResult.data || []) as Notification[]);
      setSelectedNotifications(current => current.filter(selectedId => (notificationResult.data || []).some(item => item.id === selectedId)));
    }
    setLoading(false);
  }, [loadNotifications]);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel("patient-dashboard-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments", filter: "patient_id=eq." + userId }, () => { void loadDashboard(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + userId }, () => { void loadNotifications(userId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [userId, loadDashboard, loadNotifications]);

  const clinicById = useMemo(() => new Map(clinics.map((item) => [item.id, item])), [clinics]);
  const dentistById = useMemo(() => new Map(dentists.map((item) => [item.id, item])), [dentists]);
  const today = localDateKey(new Date());
  const upcoming = appointments.filter((item) => item.appointment_date >= today && !["cancelled", "rejected", "completed"].includes(item.status || ""));
  const allHistory = appointments.filter((item) => !upcoming.some((next) => next.id === item.id));
  const history = showArchivedAppointments
    ? allHistory.filter(item => archivedAppointmentIds.includes(item.id))
    : allHistory.filter(item => !archivedAppointmentIds.includes(item.id));
  const visibleAppointments = activeTab === "upcoming" ? upcoming : history;
  const archiveCutoff = new Date(); archiveCutoff.setDate(archiveCutoff.getDate() - 30);
  const archiveCutoffDate = localDateKey(archiveCutoff);
  const oldHistoryIds = allHistory.filter(item => item.appointment_date < archiveCutoffDate && ["cancelled", "rejected", "completed"].includes(item.status || "") && !archivedAppointmentIds.includes(item.id)).map(item => item.id);
  const unreadCount = notifications.filter((item) => !item.is_read).length;

  async function updatePatientAppointment(id: string, status: "confirmed" | "cancelled") {
    setError("");
    setSuccess("");
    setAppointmentActionBusy(id);
    const { data, error: updateError } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", id)
      .eq("patient_id", userId)
      .select("id")
      .maybeSingle();
    if (updateError) {
      setError("تعذر تحديث الحجز: " + updateError.message);
    } else if (!data) {
      setError("لم يتم تحديث الحجز. ربما تغيرت حالته أو لم تعد تملك صلاحية تعديله.");
    } else {
      setSuccess(status === "confirmed" ? "تم قبول الموعد البديل وتأكيده بنجاح." : "تم إلغاء الحجز وإبلاغ الطبيب.");
      setCancelAppointmentTarget(null);
      await loadDashboard();
    }
    setAppointmentActionBusy(null);
  }

  async function submitAppointmentReview(item: Appointment) {\n    const draft = reviewDrafts[item.id];\n    if (!draft?.rating) { setError("يرجى اختيار تقييم من نجمة إلى خمس نجوم."); return; }\n    setReviewBusy(item.id); setError("");\n    const { error: reviewError } = await supabase.from("reviews").insert({ appointment_id: item.id, patient_id: userId, dentist_id: item.dentist_id, rating: draft.rating, comment: draft.comment.trim() || null });\n    if (reviewError) setError(reviewError.code === "23505" ? "سبق أن قيّمت هذا الموعد." : "تعذر إرسال التقييم: " + reviewError.message);\n    else { setReviewsByAppointment(current => ({ ...current, [item.id]: { rating: draft.rating, comment: draft.comment.trim() || null } })); setSuccess("شكراً لك، تم إرسال تقييمك للطبيب."); }\n    setReviewBusy(null);\n  }\n\n  async function archiveAppointment(id: string) {\n    const { error: archiveError } = await supabase.from("appointment_archives").upsert({ user_id: userId, appointment_id: id }, { onConflict: "user_id,appointment_id" });\n    if (archiveError) setError("تعذر أرشفة الحجز: " + archiveError.message);\n    else { setArchivedAppointmentIds(current => [...new Set([...current, id])]); setSuccess("تمت أرشفة الحجز."); }\n  }\n\n  async function deleteAppointment(id: string) {\n    const { data, error: deleteError } = await supabase.from("appointments").delete().eq("id", id).eq("patient_id", userId).in("status", ["completed", "cancelled", "rejected"]).select("id");\n    if (deleteError) setError("تعذر حذف الحجز: " + deleteError.message);\n    else if (!data?.length) setError("لم يُحذف الحجز؛ يمكن حذف الحجوزات المكتملة أو الملغاة أو المرفوضة فقط.");\n    else { setAppointments(current => current.filter(item => item.id !== id)); setArchivedAppointmentIds(current => current.filter(item => item !== id)); setSuccess("تم حذف الحجز نهائياً من حسابك."); }\n    setDeleteAppointmentTarget(null);\n  }\n\n  async function archiveOldAppointments() {
    if (!oldHistoryIds.length) return;
    const rows = oldHistoryIds.map(appointment_id => ({ user_id: userId, appointment_id }));
    const { error: archiveError } = await supabase.from("appointment_archives").insert(rows);
    if (archiveError) { setError("تعذر أرشفة الحجوزات القديمة: " + archiveError.message); return; }
    setArchivedAppointmentIds(current => [...new Set([...current, ...oldHistoryIds])]);
    setSuccess("تم إخفاء الحجوزات القديمة من السجل النشط مع الاحتفاظ بها في الأرشيف.");
  }

  async function restoreAppointmentFromArchive(id: string) {
    const { error: restoreError } = await supabase.from("appointment_archives").delete().eq("user_id", userId).eq("appointment_id", id);
    if (restoreError) { setError("تعذر استعادة الحجز: " + restoreError.message); return; }
    setArchivedAppointmentIds(current => current.filter(itemId => itemId !== id));
    setSuccess("تمت استعادة الحجز إلى السجل.");
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setError(""); setSuccess("");
    if (!nameDraft.trim()) { setError("يرجى كتابة الاسم الكامل."); return; }
    setSaving(true);
    const { data, error: updateError } = await supabase.from("profiles")
      .update({ full_name: nameDraft.trim(), phone: phoneDraft.trim() || null })
      .eq("id", userId).select("id,full_name,phone,role").maybeSingle();
    if (updateError) setError("تعذر حفظ البيانات: " + updateError.message);
    else if (data) {
      setProfile(data as Profile);
      setEditingProfile(false);
      setSuccess("تم تحديث بياناتك بنجاح.");
    } else setError("لم يتم تحديث البيانات. تحقق من صلاحيات الحساب.");
    setSaving(false);
  }

  async function openNotification(item: Notification) {
    if (!item.is_read) await markRead(item);
    setShowNotifications(false);
    if (item.type.startsWith("subscription_")) { navigate("/clinic-portal"); return; }
    if (item.type.startsWith("dentist_application_")) { navigate(item.type === "dentist_application_approved" ? "/dentist/schedule" : "/dentist/status"); return; }
    if (item.type.startsWith("support_ticket")) {
      await deleteNotification(item);
      const ticketId = String(item.metadata?.ticket_id || "");
      navigate("/appointments?section=support" + (ticketId ? "&ticket_id=" + encodeURIComponent(ticketId) : ""));
      return;
    }
    if (item.type === "chat_message" && item.appointment_id) { navigate("/chat/" + item.appointment_id); return; }
    if (item.appointment_id) { navigate("/appointments#appointment-" + item.appointment_id); return; }
    navigate("/appointments");
  }

  async function markRead(item: Notification) {
    if (item.is_read) return;
    const { error: updateError } = await supabase.from("notifications").update({ is_read: true }).eq("id", item.id).eq("user_id", userId);
    if (!updateError) setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, is_read: true } : n));
  }

  async function deleteNotification(item: Notification) {
    const { data: deleted, error: deleteError } = await supabase.from("notifications").delete().eq("id", item.id).eq("user_id", userId).select("id");
    if (deleteError) setError("تعذر حذف الإشعار: " + deleteError.message);
    else if (!deleted?.length) setError("لم يُحذف الإشعار: لم تُرجع قاعدة البيانات أي سجل محذوف.");
    else { setNotifications(current => current.filter(n => n.id !== item.id)); setSelectedNotifications(current => current.filter(id => id !== item.id)); }
  }

  async function markAllRead() {
    const { error: updateError } = await supabase.from("notifications").update({ is_read: true }).eq("user_id", userId).eq("is_read", false);
    if (updateError) setError("تعذر تحديث الإشعارات.");
    else setNotifications((current) => current.map((n) => ({ ...n, is_read: true })));
  }

  async function deleteSelectedNotifications() {
    if (!selectedNotifications.length || notificationBusy) return;
    setNotificationBusy(true); setError("");
    const { data: deleted, error: deleteError } = await supabase.from("notifications").delete().eq("user_id", userId).in("id", selectedNotifications).select("id");
    if (deleteError) setError("تعذر حذف الإشعارات المحددة: " + deleteError.message);
    else if (!deleted?.length) setError("لم يتم حذف أي إشعار محدد. تحقق من صلاحيات الحساب.");
    else { const removed = new Set(deleted.map(row => row.id)); setNotifications(current => current.filter(item => !removed.has(item.id))); setSelectedNotifications([]); }
    setNotificationBusy(false);
  }

  async function deleteAllNotifications() {
    if (!notifications.length || notificationBusy) return;
    setNotificationBusy(true); setError("");
    const { data: deleted, error: deleteError } = await supabase.from("notifications").delete().eq("user_id", userId).select("id");
    if (deleteError) setError("تعذر حذف كل الإشعارات: " + deleteError.message);
    else { const removed = new Set((deleted || []).map(row => row.id)); setNotifications(current => current.filter(item => !removed.has(item.id))); setSelectedNotifications([]); if (!removed.size) setError("لا توجد إشعارات قابلة للحذف."); }
    setNotificationBusy(false);
  }

  async function logout() {
    setLoggingOut(true);
    const { error: logoutError } = await supabase.auth.signOut();
    if (logoutError) { setError(logoutError.message); setLoggingOut(false); return; }
    navigate("/login", { replace: true });
  }

  return (
    <main dir="rtl" className="min-h-screen bg-[#f4f8f8] text-slate-800 patient-dashboard">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-700 text-2xl text-white shadow-lg shadow-teal-900/15">✦</span>
            <span><strong className="block text-lg font-black tracking-tight text-slate-900">Dental World</strong><small className="text-xs text-slate-500">عالم طب الأسنان</small></span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/" aria-label="العودة إلى الصفحة الرئيسية" title="الصفحة الرئيسية" className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 text-sm font-extrabold text-teal-800 transition hover:bg-teal-100">
              <House size={18} />
              <span className="hidden sm:inline">الرئيسية</span>
            </Link>
            <div className="relative">
              <button onClick={() => setShowNotifications((v) => !v)} aria-label="الإشعارات" className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-teal-50">
                <Bell size={19} />
                {unreadCount > 0 && <span className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
              </button>
              {showNotifications && <div className="fixed left-1/2 top-16 z-[100] w-[min(22rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between gap-2 border-b p-3"><strong className="text-sm">الإشعارات</strong><button onClick={() => setShowNotifications(false)} aria-label="إغلاق" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><XCircle size={18}/></button></div>
                {notifications.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2 text-[11px]">
                  <label className="flex items-center gap-2 font-bold text-slate-600"><input type="checkbox" checked={notifications.length > 0 && selectedNotifications.length === notifications.length} onChange={(e) => setSelectedNotifications(e.target.checked ? notifications.map(n => n.id) : [])}/> تحديد الكل</label>
                  <div className="flex flex-wrap items-center gap-3"><button onClick={() => void markAllRead()} className="font-bold text-teal-700">قراءة الكل</button><button disabled={notificationBusy || !selectedNotifications.length} onClick={() => setNotificationConfirmation({ title: "حذف الإشعارات المحددة", message: "سيتم حذف الإشعارات التي اخترتها من حسابك فقط. لا يمكن التراجع عن ذلك.", confirmLabel: "نعم، حذف المحدد", action: () => { setNotificationConfirmation(null); void deleteSelectedNotifications(); } })} className="font-bold text-rose-600 disabled:opacity-40">حذف المحدد ({selectedNotifications.length})</button><button disabled={notificationBusy} onClick={() => setNotificationConfirmation({ title: "حذف جميع الإشعارات", message: "سيتم حذف جميع إشعارات حسابك فقط، ولن تتأثر إشعارات الطبيب أو المدير. لا يمكن التراجع عن الحذف.", confirmLabel: "نعم، حذف الكل", action: () => { setNotificationConfirmation(null); void deleteAllNotifications(); } })} className="font-bold text-rose-700 disabled:opacity-40">حذف الكل</button></div>
                </div>}
                <div className="max-h-[min(65vh,24rem)] overflow-y-auto">{notifications.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">لا توجد إشعارات حتى الآن.</p> : notifications.map((item) => <div key={item.id} className={`border-b p-3 ${item.is_read ? "bg-white" : "bg-teal-50/70"}`}>
                  <div className="flex items-start gap-2"><input aria-label="تحديد الإشعار" type="checkbox" checked={selectedNotifications.includes(item.id)} onChange={(e) => setSelectedNotifications(current => e.target.checked ? [...current,item.id] : current.filter(id => id !== item.id))} className="mt-1 shrink-0"/>
                    <button onClick={() => void openNotification(item)} className="min-w-0 flex-1 text-right"><span className="flex items-center justify-between gap-2 text-sm font-extrabold">{item.title}{!item.is_read && <i className="h-2 w-2 shrink-0 rounded-full bg-teal-600"/>}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{item.message}</span><span className="mt-2 block text-[10px] text-slate-400">{new Date(item.created_at).toLocaleString("ar-LY")}</span></button>
                    <button onClick={() => setNotificationConfirmation({ title: "حذف الإشعار", message: "هل تريد حذف هذا الإشعار من حسابك؟", confirmLabel: "نعم، حذف", action: () => { setNotificationConfirmation(null); void deleteNotification(item); } })} aria-label="حذف الإشعار" className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50">حذف</button>
                  </div></div>)}</div>
              </div>}
            </div>
            <ProfileSettingsMenu role="patient" userId={userId} fullName={profile?.full_name || ""} avatarUrl={profile?.avatar_url} />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:py-10">
        <section className="relative mb-7 overflow-hidden rounded-[2rem] bg-gradient-to-l from-[#073b3b] via-[#087e78] to-[#16a6a0] p-6 text-white shadow-xl shadow-teal-950/10 sm:p-9">
          <div className="pointer-events-none absolute -left-16 -top-24 h-72 w-72 rounded-full border-[35px] border-white/5" />
          <div className="pointer-events-none absolute left-1/3 top-1/2 h-48 w-48 rounded-full bg-cyan-300/10 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div><span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold text-teal-50"><Sparkles size={14} /> مساحتك الصحية في مكان واحد</span>
              <h1 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">أهلاً بك، {profile?.full_name?.split(" ")[0] || "ضيفنا"} 👋</h1>
              <p className="mt-3 max-w-xl text-sm leading-7 text-teal-50 sm:text-base">تابع مواعيدك، اكتشف نخبة أطباء الأسنان، واعتنِ بابتسامتك بكل سهولة.</p>
            </div>
            <Link to="/" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 font-extrabold text-teal-900 shadow-lg transition hover:-translate-y-0.5 hover:bg-teal-50"><Search size={18} /> احجز موعداً جديداً</Link>
          </div>
        </section>

        {error && <div role="alert" className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</div>}
        {success && <div role="status" className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{success}</div>}

        <section className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-bold text-slate-500">المواعيد القادمة</span><span className="rounded-xl bg-teal-50 p-2 text-teal-700"><CalendarDays size={19} /></span></div><strong className="mt-3 block text-3xl font-black text-slate-900">{upcoming.length}</strong><span className="mt-1 block text-xs text-slate-400">مواعيد بانتظارك</span></div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-bold text-slate-500">إشعارات غير مقروءة</span><span className="rounded-xl bg-amber-50 p-2 text-amber-700"><Bell size={19} /></span></div><strong className="mt-3 block text-3xl font-black text-slate-900">{unreadCount}</strong><span className="mt-1 block text-xs text-slate-400">ابقَ على اطلاع بآخر التحديثات</span></div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-bold text-slate-500">حالة الحساب</span><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><ShieldCheck size={19} /></span></div><strong className="mt-3 block text-xl font-black text-emerald-700">حساب نشط</strong><span className="mt-1 block text-xs text-slate-400">بياناتك محفوظة بأمان</span></div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <section className="min-w-0 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-extrabold tracking-wide text-teal-700">مواعيدك الطبية</p><h2 className="mt-1 text-2xl font-black text-slate-900">حجوزاتي</h2></div>
              <div className="flex flex-wrap items-center gap-2"><button onClick={() => { setActiveTab("upcoming"); setShowArchivedAppointments(false); }} className={`rounded-lg px-3 py-2 text-xs font-extrabold sm:text-sm ${activeTab === "upcoming" ? "bg-white text-teal-800 shadow-sm" : "text-slate-500"}`}>القادمة ({upcoming.length})</button><button onClick={() => { setActiveTab("history"); setShowArchivedAppointments(false); }} className={`rounded-lg px-3 py-2 text-xs font-extrabold sm:text-sm ${activeTab === "history" && !showArchivedAppointments ? "bg-white text-teal-800 shadow-sm" : "text-slate-500"}`}>السجل ({allHistory.length - archivedAppointmentIds.filter(id => allHistory.some(item => item.id === id)).length})</button><button onClick={() => { setActiveTab("history"); setShowArchivedAppointments(true); }} className={`rounded-lg px-3 py-2 text-xs font-extrabold sm:text-sm ${showArchivedAppointments ? "bg-white text-teal-800 shadow-sm" : "text-slate-500"}`}>الأرشيف ({archivedAppointmentIds.length})</button></div>
            </div>
            {loading ? <div className="py-16 text-center text-sm text-slate-500"><Activity className="mx-auto mb-3 animate-pulse text-teal-600" />جاري تحميل حجوزاتك...</div> : visibleAppointments.length === 0 ? <div className="my-7 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-700"><CalendarDays size={26} /></span><h3 className="mt-4 text-lg font-extrabold text-slate-800">{activeTab === "upcoming" ? "لا توجد مواعيد قادمة" : "لا يوجد سجل حجوزات بعد"}</h3><p className="mt-2 text-sm leading-6 text-slate-500">ابدأ باكتشاف العيادات والأطباء واختر الموعد المناسب لك.</p><Link to="/" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white hover:bg-teal-800">استكشف العيادات <ChevronLeft size={16} /></Link></div> : <>{activeTab === "history" && !showArchivedAppointments && oldHistoryIds.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900"><span>لديك {oldHistoryIds.length} حجوزات قديمة منتهية أو ملغاة يمكن إخفاؤها من السجل.</span><button onClick={() => void archiveOldAppointments()} className="rounded-lg bg-amber-700 px-3 py-2 font-bold text-white">أرشفة الحجوزات القديمة</button></div>}
             <div className="mt-6 space-y-4">{visibleAppointments.map((item) => {
              const clinic = clinicById.get(item.clinic_id);
              const dentist = dentistById.get(item.dentist_id);
              const state = statusInfo[item.status || "pending"] || statusInfo.pending;
              const StatusIcon = state.icon;
              const isArchived = archivedAppointmentIds.includes(item.id);
              const canArchive = ["cancelled", "rejected", "completed"].includes(item.status || "");
              return <article id={"appointment-" + item.id} key={item.id} className="rounded-2xl border border-slate-200 p-4 transition hover:border-teal-200 hover:shadow-md sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><Stethoscope size={21} /></span><div><h3 className="font-extrabold text-slate-900">{clinic?.name || "عيادة أسنان"}</h3><p className="mt-1 text-sm text-slate-500">{dentist?.full_name || "الطبيب المعالج"}{dentist?.specialty ? " · " + dentist.specialty : ""}</p></div></div><span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold ring-1 ${state.className}`}><StatusIcon size={14} />{state.label}</span></div><div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600 sm:grid-cols-2"><span className="flex items-center gap-2"><CalendarDays size={16} className="text-teal-700" />{formatDate(item.appointment_date)}</span><span className="flex items-center gap-2"><Clock3 size={16} className="text-teal-700" />{formatTime(item.appointment_time)}</span></div>{clinic?.address && ["confirmed", "completed"].includes(item.status || "") ? <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><MapPin size={14} />{clinic.address} · {clinic.city}</p> : item.status === "pending" ? <p className="mt-3 text-xs font-bold text-teal-700">سيظهر عنوان العيادة بعد تأكيد الطبيب للحجز.</p> : null}{item.notes && <p className="mt-3 border-t pt-3 text-sm leading-6 text-slate-500">ملاحظاتك: {item.notes}</p>}{item.status === "completed" && !isArchived && (reviewsByAppointment[item.id] ? <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3"><p className="text-sm font-extrabold text-emerald-800">تم إرسال تقييمك: {"★".repeat(reviewsByAppointment[item.id].rating)}{"☆".repeat(5-reviewsByAppointment[item.id].rating)}</p>{reviewsByAppointment[item.id].comment && <p className="mt-1 text-sm text-emerald-700">{reviewsByAppointment[item.id].comment}</p>}</div> : <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="font-extrabold text-amber-900">تم إنهاء جلستك. كيف كانت تجربتك؟</p><div className="mt-3 flex items-center gap-1" role="group" aria-label="تقييم الطبيب">{[1,2,3,4,5].map(value => <button key={value} type="button" onClick={() => setReviewDrafts(current => ({...current,[item.id]:{rating:value,comment:current[item.id]?.comment||""}}))} className="p-1 text-2xl" aria-label={value+" نجوم"}><Star size={25} fill={(reviewDrafts[item.id]?.rating||0)>=value?"#f59e0b":"none"} className={(reviewDrafts[item.id]?.rating||0)>=value?"text-amber-500":"text-slate-300"}/></button>)}</div><textarea value={reviewDrafts[item.id]?.comment||""} onChange={event => setReviewDrafts(current => ({...current,[item.id]:{rating:current[item.id]?.rating||0,comment:event.target.value}}))} rows={2} placeholder="اكتب تعليقك عن تجربتك (اختياري)" className="mt-3 w-full rounded-xl border border-amber-200 bg-white p-3 text-sm"/><button type="button" disabled={reviewBusy===item.id || !reviewDrafts[item.id]?.rating} onClick={() => void submitAppointmentReview(item)} className="mt-3 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{reviewBusy===item.id?"جارٍ إرسال التقييم...":"إرسال التقييم"}</button></div>)}<div className="mt-4 flex flex-wrap gap-2">{isArchived ? <button type="button" onClick={() => void restoreAppointmentFromArchive(item.id)} className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-800">استعادة إلى السجل</button> : canArchive && <><button type="button" onClick={() => void archiveAppointment(item.id)} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800"><Archive size={15} className="inline ml-1"/>أرشفة الحجز</button><button type="button" onClick={() => setDeleteAppointmentTarget(item.id)} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700"><Trash2 size={15} className="inline ml-1"/>حذف الحجز</button></>}{item.status === "cancelled" && <Link to={"/clinic/" + item.clinic_id} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-teal-800">حجز موعد جديد</Link>}<Link to={"/chat/" + item.id} className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-extrabold text-teal-800 hover:bg-teal-100">{item.status === "cancelled" ? "💬 مراسلة الطبيب بشأن موعد بديل" : "💬 مراسلة الطبيب"}</Link>{item.status === "rescheduled" ? <><button type="button" onClick={() => void updatePatientAppointment(item.id, "confirmed")} disabled={appointmentActionBusy === item.id} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{appointmentActionBusy === item.id ? "جارٍ التحديث..." : "✓ قبول الموعد البديل"}</button><button type="button" onClick={() => setCancelAppointmentTarget(item.id)} disabled={appointmentActionBusy === item.id} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50">رفض الموعد البديل</button></> : ["pending", "confirmed"].includes(item.status || "") ? <button type="button" onClick={() => setCancelAppointmentTarget(item.id)} disabled={appointmentActionBusy === item.id} className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">إلغاء الحجز</button> : null}</div></article>;
            })}</div></>}
          </section>

          <aside className="space-y-5">
            <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between"><div><p className="text-xs font-extrabold text-teal-700">حسابك</p><h2 className="mt-1 text-lg font-black">الملف الشخصي</h2></div><span className="rounded-xl bg-slate-100 p-2 text-slate-600"><UserRound size={19} /></span></div>
              {editingProfile ? <form onSubmit={(event) => void saveProfile(event)} className="mt-5 space-y-3"><label className="block text-xs font-bold text-slate-600">الاسم الكامل<input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-teal-600" /></label><label className="block text-xs font-bold text-slate-600">رقم الهاتف<input value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} dir="ltr" className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-left text-sm outline-none focus:border-teal-600" /></label><div className="flex gap-2"><button disabled={saving} className="flex-1 rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? "جارٍ الحفظ..." : "حفظ"}</button><button type="button" onClick={() => { setEditingProfile(false); setNameDraft(profile?.full_name || ""); setPhoneDraft(profile?.phone || ""); }} className="rounded-xl border px-3 text-sm font-bold text-slate-600">إلغاء</button></div></form> : <div className="mt-5"><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-100 to-cyan-100 text-xl font-black text-teal-800">{(profile?.full_name || "م").trim().charAt(0)}</div><h3 className="mt-3 font-extrabold text-slate-900">{profile?.full_name || "لم يحدد الاسم"}</h3><p className="mt-1 break-all text-xs text-slate-500">{profile?.phone || "لم يضف رقم هاتف"}</p><button onClick={() => setEditingProfile(true)} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-teal-200 hover:text-teal-700"><Settings2 size={14} /> تعديل البيانات</button></div>}
            </section>
            <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#e8f7f5] to-[#f0f9ff] p-5"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-teal-700 shadow-sm"><Heart size={20} /></span><h3 className="mt-4 font-black text-slate-900">ابتسامتك تستحق الأفضل</h3><p className="mt-2 text-sm leading-6 text-slate-600">اكتشف الأطباء والعيادات المعتمدة بالقرب منك واحجز موعدك بسهولة.</p><Link to="/" className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-teal-800">اكتشف العيادات <ChevronLeft size={16} /></Link></section>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-6 text-slate-500"><ShieldCheck size={17} className="mb-2 text-emerald-600" />بيانات حسابك وحجوزاتك تظهر لك وحدك وفق صلاحيات الوصول الآمنة.</div>
          </aside>
        </div>
      </div>
      <SupportCenter role="patient" initialTicketId={new URLSearchParams(location.search).get("ticket_id")} />
      <ConfirmationDialog open={!!notificationConfirmation} title={notificationConfirmation?.title || ""} message={notificationConfirmation?.message || ""} confirmLabel={notificationConfirmation?.confirmLabel} tone="danger" busy={notificationBusy} onConfirm={() => notificationConfirmation?.action()} onCancel={() => setNotificationConfirmation(null)} />
      <ConfirmationDialog open={!!deleteAppointmentTarget} title="حذف الحجز نهائياً" message="سيتم حذف سجل الحجز ورسائل المحادثة والبلاغات المرتبطة به. لا يمكن التراجع عن هذه العملية. هل تريد المتابعة؟" confirmLabel="نعم، حذف نهائياً" tone="danger" busy={!!appointmentActionBusy} onConfirm={() => { if (deleteAppointmentTarget) void deleteAppointment(deleteAppointmentTarget); }} onCancel={() => setDeleteAppointmentTarget(null)} />\n      <ConfirmationDialog open={!!cancelAppointmentTarget} title="تأكيد إلغاء الحجز" message="هل تريد إلغاء هذا الموعد؟ سيتم إشعار الطبيب بتغيير الحالة." confirmLabel="نعم، إلغاء الموعد" tone="danger" busy={!!appointmentActionBusy} onConfirm={() => { if (cancelAppointmentTarget) void updatePatientAppointment(cancelAppointmentTarget, "cancelled"); }} onCancel={() => setCancelAppointmentTarget(null)} />
      <ConfirmationDialog open={showLogoutConfirmation} title="تسجيل الخروج" message="هل أنت متأكد من تسجيل الخروج من حسابك؟" confirmLabel="نعم، تسجيل الخروج" tone="danger" busy={loggingOut} onConfirm={() => { setShowLogoutConfirmation(false); void logout(); }} onCancel={() => setShowLogoutConfirmation(false)} />
      <footer className="mt-12 border-t border-slate-200 bg-white py-7 text-center text-xs text-slate-400">Dental World © {new Date().getFullYear()} · عالم طب الأسنان · صحتك وابتسامتك تهمنا</footer>
    </main>
  );
}
