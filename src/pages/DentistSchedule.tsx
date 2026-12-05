import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmationDialog from "../components/ConfirmationDialog";
import { Bell, X, CalendarDays, Clock3 } from "lucide-react";

type Schedule = {
  id: string;
  dentist_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  is_active: boolean;
};

type Appointment = {
  id: string;
  patient_id: string;
  clinic_id: string;
  appointment_date: string;
  appointment_time: string;
  status: string | null;
  notes: string | null;
};

type Notification = {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  appointment_id: string | null;
};

const days = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

export default function DentistSchedule() {
  const navigate = useNavigate();

  const [userId, setUserId] = useState("");
  const [dentistId, setDentistId] = useState("");
  const [dentistName, setDentistName] = useState("");
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [rescheduleTarget, setRescheduleTarget] = useState<string | null>(null);
  const [newDate, setNewDate] = useState("");
  const [newTime, setNewTime] = useState("10:00");
  const [appointmentBusy, setAppointmentBusy] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([]);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [archivedAppointmentIds, setArchivedAppointmentIds] = useState<string[]>([]);
  const [showArchivedAppointments, setShowArchivedAppointments] = useState(false);
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; tone: "danger" | "success"; action: () => void } | null>(null);

  const [day, setDay] = useState("0");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [duration, setDuration] = useState("30");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const unreadCount = notifications.filter(
    (item) => !item.is_read
  ).length;
  const archiveCutoff = new Date(); archiveCutoff.setDate(archiveCutoff.getDate() - 30);
  const archiveCutoffDate = archiveCutoff.toISOString().slice(0, 10);
  const oldAppointmentIds = appointments.filter(item => item.appointment_date < archiveCutoffDate && ["cancelled", "rejected", "completed"].includes(item.status || "") && !archivedAppointmentIds.includes(item.id)).map(item => item.id);
  const visibleAppointments = appointments.filter(item => showArchivedAppointments ? archivedAppointmentIds.includes(item.id) : !archivedAppointmentIds.includes(item.id));

  const loadNotifications = useCallback(async (currentUserId: string) => {
    const { data, error: notificationError } = await supabase
      .from("notifications")
      .select("id,title,message,type,appointment_id,is_read,created_at")
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (!notificationError) {
      setNotifications((data || []) as Notification[]);
      setSelectedNotifications(current => current.filter(id => (data || []).some((item: any) => item.id === id)));
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      setError("تعذر التحقق من حساب الدخول.");
      setLoading(false);
      return;
    }

    setUserId(authData.user.id);

    const { data: dentist, error: dentistError } = await supabase
      .from("dentists")
      .select("id,full_name")
      .eq("user_id", authData.user.id)
      .eq("is_approved", true)
      .maybeSingle();

    if (dentistError || !dentist) {
      setError("هذا الحساب غير مرتبط بطبيب معتمد.");
      setLoading(false);
      return;
    }

    setDentistId(dentist.id);
    setDentistName(dentist.full_name);

    const { data: appointmentRows, error: appointmentError } = await supabase
      .from("appointments")
      .select("id,patient_id,clinic_id,appointment_date,appointment_time,status,notes")
      .eq("dentist_id", dentist.id)
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true });

    if (appointmentError) {
      setError("تعذر تحميل الحجوزات: " + appointmentError.message);
    } else {
      setAppointments((appointmentRows || []) as Appointment[]);
      const { data: archiveRows, error: archiveError } = await supabase.from("appointment_archives").select("appointment_id").eq("user_id", authData.user.id);
      if (archiveError) setError("تعذر تحميل أرشيف الحجوزات: " + archiveError.message);
      else setArchivedAppointmentIds((archiveRows || []).map((row: { appointment_id: string }) => row.appointment_id));
    }

    const { data, error: scheduleError } = await supabase
      .from("dentist_working_hours")
      .select("*")
      .eq("dentist_id", dentist.id)
      .order("day_of_week")
      .order("start_time");

    if (scheduleError) {
      setError("تعذر تحميل جدول العمل: " + scheduleError.message);
    } else {
      setSchedules((data || []) as Schedule[]);
    }

    await loadNotifications(authData.user.id);
    setLoading(false);
  }, [loadNotifications]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!userId || !dentistId) return;

    const channel = supabase
      .channel("doctor-notifications-" + userId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: "user_id=eq." + userId,
        },
        () => {
          loadNotifications(userId);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "appointments",
          filter: "dentist_id=eq." + dentistId,
        },
        () => {
          loadData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, dentistId, loadNotifications, loadData]);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      const { error: logoutError } = await supabase.auth.signOut();

      if (logoutError) throw logoutError;

      navigate("/login", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر تسجيل الخروج."
      );
      setLoggingOut(false);
    }
  }

  async function openNotification(item: Notification) {
    if (!item.is_read) await markAsRead(item.id);
    setShowNotifications(false);
    if (item.type === "chat_message" && item.appointment_id) { navigate("/chat/" + item.appointment_id); return; }
    navigate("/dentist/schedule" + (item.appointment_id ? "#appointment-" + item.appointment_id : ""));
  }

  async function markAsRead(id: string) {
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", userId);

    if (updateError) {
      setError("تعذر تحديث الإشعار: " + updateError.message);
      return;
    }

    setNotifications((current) =>
      current.map((item) =>
        item.id === id ? { ...item, is_read: true } : item
      )
    );
  }

  async function deleteNotification(id: string) {
    const { data: deleted, error: deleteError } = await supabase.from("notifications").delete().eq("id", id).eq("user_id", userId).select("id");
    if (deleteError) setError("تعذر حذف الإشعار: " + deleteError.message);
    else if (!deleted?.length) setError("لم يُحذف الإشعار: لم تُرجع قاعدة البيانات أي سجل محذوف.");
    else { setNotifications(current => current.filter(item => item.id !== id)); setSelectedNotifications(current => current.filter(itemId => itemId !== id)); }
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

  async function archiveOldAppointments() {
    if (!oldAppointmentIds.length) return;
    const rows = oldAppointmentIds.map(appointment_id => ({ user_id: userId, appointment_id }));
    const { error: archiveError } = await supabase.from("appointment_archives").insert(rows);
    if (archiveError) setError("تعذر أرشفة الحجوزات القديمة: " + archiveError.message);
    else { setArchivedAppointmentIds(current => [...new Set([...current, ...oldAppointmentIds])]); setMessage("تم إخفاء الحجوزات القديمة من القائمة مع الاحتفاظ بها في الأرشيف."); }
  }

  async function restoreAppointmentFromArchive(id: string) {
    const { error: restoreError } = await supabase.from("appointment_archives").delete().eq("user_id", userId).eq("appointment_id", id);
    if (restoreError) setError("تعذر استعادة الحجز: " + restoreError.message);
    else { setArchivedAppointmentIds(current => current.filter(itemId => itemId !== id)); setMessage("تمت استعادة الحجز إلى القائمة."); }
  }

  async function markAllAsRead() {
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);

    if (updateError) {
      setError("تعذر تحديث الإشعارات.");
      return;
    }

    setNotifications((current) =>
      current.map((item) => ({ ...item, is_read: true }))
    );
  }

  async function updateAppointmentStatus(id: string, status: "confirmed" | "rejected" | "completed") {
    const currentAppointment = appointments.find((item) => item.id === id);
    if (!currentAppointment) return;
    if (currentAppointment.status === "pending" && !["confirmed", "rejected"].includes(status)) {
      setError("يجب قبول طلب الحجز أو رفضه أولاً قبل أي إجراء آخر.");
      return;
    }
    if (status === "completed" && currentAppointment.status !== "confirmed") {
      setError("لا يمكن تسجيل الموعد كمكتمل إلا بعد قبول الحجز.");
      return;
    }
    setError("");
    setMessage("");
    setAppointmentBusy(id);
    const { error: updateError } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", id)
      .eq("dentist_id", dentistId);

    if (updateError) {
      setError("تعذر تحديث حالة الحجز: " + updateError.message);
    } else {
      setAppointments((current) => current.map((item) => item.id === id ? { ...item, status } : item));
      setMessage(status === "confirmed"
        ? "تم قبول الحجز وتأكيد الموعد بنجاح."
        : status === "rejected"
          ? "تم رفض طلب الحجز وإبلاغ المريض."
          : "تم تسجيل الموعد كمكتمل بعد تأكيده.");
    }
    setAppointmentBusy(null);
  }

  async function rescheduleAppointment(id: string) {
    if (!newDate || !newTime) {
      setError("يرجى اختيار التاريخ والوقت الجديدين.");
      return;
    }
    setError("");
    setMessage("");
    setAppointmentBusy(id);
    const { error: updateError } = await supabase
      .from("appointments")
      .update({ appointment_date: newDate, appointment_time: newTime, status: "rescheduled" })
      .eq("id", id)
      .eq("dentist_id", dentistId);

    if (updateError) {
      setError("تعذر تعديل الموعد: " + updateError.message);
    } else {
      setAppointments((current) => current.map((item) => item.id === id ? { ...item, appointment_date: newDate, appointment_time: newTime, status: "rescheduled" } : item));
      setMessage("تم إرسال اقتراح موعد بديل للمريض، وينتظر موافقته.");
      setRescheduleTarget(null);
    }
    setAppointmentBusy(null);
  }

  async function addSchedule() {
    setError("");
    setMessage("");

    if (!dentistId) return;

    if (start >= end) {
      setError("وقت نهاية الدوام يجب أن يكون بعد وقت البداية.");
      return;
    }

    const selectedDay = Number(day);

    const overlaps = schedules.some(
      (item) =>
        item.day_of_week === selectedDay &&
        start < item.end_time &&
        end > item.start_time
    );

    if (overlaps) {
      setError("يوجد تداخل مع فترة عمل أخرى في اليوم نفسه.");
      return;
    }

    setSaving(true);

    const { error: insertError } = await supabase
      .from("dentist_working_hours")
      .insert({
        dentist_id: dentistId,
        day_of_week: selectedDay,
        start_time: start,
        end_time: end,
        slot_duration_minutes: Number(duration),
        is_active: true,
      });

    if (insertError) {
      setError("تعذرت إضافة الفترة: " + insertError.message);
    } else {
      setMessage("تمت إضافة فترة العمل بنجاح.");
      await loadData();
    }

    setSaving(false);
  }

  async function deleteSchedule(id: string) {
    setError("");
    setMessage("");

    const { error: deleteError } = await supabase
      .from("dentist_working_hours")
      .delete()
      .eq("id", id)
      .eq("dentist_id", dentistId);

    if (deleteError) {
      setError("تعذر حذف الفترة: " + deleteError.message);
    } else {
      setMessage("تم حذف فترة العمل.");
      await loadData();
    }
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 text-slate-800 dentist-dashboard">
      <header className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2">
            <span className="text-3xl">🦷</span>
            <div>
              <h1 className="font-extrabold text-xl text-teal-700">
                Dental World
              </h1>
              <p className="text-xs text-slate-500">عالم طب الأسنان</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                aria-label="الإشعارات"
                className="relative w-11 h-11 rounded-xl border bg-white hover:bg-slate-50 flex items-center justify-center text-xl"
              >
                🔔
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-xs font-extrabold flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="fixed left-1/2 top-16 z-[100] w-[min(22rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                  <div className="flex items-center justify-between gap-2 border-b p-3"><h3 className="text-sm font-extrabold">الإشعارات</h3><button onClick={() => setShowNotifications(false)} aria-label="إغلاق" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={18}/></button></div>
                  {notifications.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2 text-[11px]">
                    <label className="flex items-center gap-2 font-bold text-slate-600"><input type="checkbox" checked={notifications.length > 0 && selectedNotifications.length === notifications.length} onChange={(e) => setSelectedNotifications(e.target.checked ? notifications.map(n => n.id) : [])}/> تحديد الكل</label>
                    <div className="flex flex-wrap items-center gap-3"><button onClick={() => void markAllAsRead()} className="font-bold text-teal-700">قراءة الكل</button><button disabled={notificationBusy || !selectedNotifications.length} onClick={() => setConfirmation({ title: "حذف الإشعارات المحددة", message: "سيتم حذف الإشعارات المحددة من حساب الطبيب فقط، ولا تتأثر إشعارات المرضى أو المدير.", confirmLabel: "نعم، حذف المحدد", tone: "danger", action: () => { setConfirmation(null); void deleteSelectedNotifications(); } })} className="font-bold text-rose-600 disabled:opacity-40">حذف المحدد ({selectedNotifications.length})</button><button disabled={notificationBusy} onClick={() => setConfirmation({ title: "حذف جميع الإشعارات", message: "سيتم حذف جميع إشعارات حساب الطبيب فقط. لا يمكن التراجع عن الحذف.", confirmLabel: "نعم، حذف الكل", tone: "danger", action: () => { setConfirmation(null); void deleteAllNotifications(); } })} className="font-bold text-rose-700 disabled:opacity-40">حذف الكل</button></div>
                  </div>}
                  <div className="max-h-[min(65vh,24rem)] overflow-y-auto">
                    {notifications.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">لا توجد إشعارات حتى الآن.</p> : notifications.map(item => (
                      <div key={item.id} className={`border-b p-3 ${item.is_read ? "bg-white" : "bg-teal-50"}`}>
                        <div className="flex items-start gap-2"><input type="checkbox" aria-label="تحديد الإشعار" checked={selectedNotifications.includes(item.id)} onChange={e => setSelectedNotifications(current => e.target.checked ? [...current,item.id] : current.filter(id => id !== item.id))} className="mt-1 shrink-0"/>
                          <button onClick={() => void openNotification(item)} className="min-w-0 flex-1 text-right"><div className="flex items-center justify-between gap-2"><span className="text-sm font-bold">{item.title}</span>{!item.is_read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-red-600"/>}</div><p className="mt-1 text-xs leading-5 text-slate-600">{item.message}</p><p className="mt-2 text-[10px] text-slate-400">{new Date(item.created_at).toLocaleString("ar-LY")}</p></button>
                          <button onClick={() => setConfirmation({ title: "حذف الإشعار", message: "هل تريد حذف هذا الإشعار من حساب الطبيب؟", confirmLabel: "نعم، حذف", tone: "danger", action: () => { setConfirmation(null); void deleteNotification(item.id); } })} className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50">حذف</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setConfirmation({ title: "تسجيل الخروج", message: "هل أنت متأكد من تسجيل الخروج من حساب الطبيب؟", confirmLabel: "نعم، تسجيل الخروج", tone: "danger", action: () => { setConfirmation(null); void handleLogout(); } })}
              disabled={loggingOut}
              className="rounded-xl bg-red-50 border border-red-100 text-red-700 px-3 py-2 text-sm font-bold hover:bg-red-100 disabled:opacity-50"
            >
              {loggingOut ? "..." : "تسجيل الخروج"}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-8">
        <section className="rounded-3xl bg-gradient-to-l from-teal-950 to-teal-700 text-white p-6 md:p-9 mb-8 shadow-lg">
          <p className="text-teal-200 font-bold mb-2">
            لوحة تحكم الطبيب
          </p>
          <h1 className="text-3xl md:text-4xl font-extrabold">
            أهلاً بك، {dentistName || "دكتورنا"}
          </h1>
          <p className="text-teal-100 mt-3">
            إدارة أوقات العمل ومتابعة الإشعارات من مكان واحد.
          </p>
          <Link
            to="/"
            className="inline-block mt-5 bg-white text-teal-800 rounded-xl px-5 py-3 font-bold hover:bg-teal-50"
          >
            العودة إلى الرئيسية
          </Link>
        </section>

        <section className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white rounded-2xl border p-5 shadow-sm">
            <p className="text-sm text-slate-500">فترات العمل</p>
            <p className="text-3xl font-extrabold text-teal-700 mt-2">
              {schedules.length}
            </p>
          </div>

          <div className="bg-white rounded-2xl border p-5 shadow-sm">
            <p className="text-sm text-slate-500">إشعارات غير مقروءة</p>
            <p className="text-3xl font-extrabold text-red-600 mt-2">
              {unreadCount}
            </p>
          </div>

          <div className="bg-white rounded-2xl border p-5 shadow-sm col-span-2 md:col-span-1">
            <p className="text-sm text-slate-500">حالة الحساب</p>
            <p className="text-lg font-extrabold text-green-700 mt-2">
              ✓ طبيب معتمد
            </p>
          </div>
        </section>

        {loading && (
          <div className="bg-white rounded-2xl p-8 text-center">
            جاري تحميل بيانات الطبيب...
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-5 mb-6">
            {error}
          </div>
        )}

        {message && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl p-4 mb-6">
            {message}
          </div>
        )}

        {!loading && dentistId && (
          <>
            <section className="bg-white rounded-3xl border shadow-sm p-6 md:p-8 mb-8">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div>
                  <p className="text-teal-700 font-bold text-sm">إدارة المواعيد</p>
                  <h2 className="text-2xl font-extrabold mt-1">طلبات الحجز</h2>
                  <p className="text-slate-500 text-sm mt-2">راجع الطلب واتخذ قرارك، وسيظهر التحديث مباشرة في حساب المريض.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-bold text-amber-800">{appointments.filter((item) => (item.status || "pending") === "pending").length} بانتظار القرار</span><button onClick={() => setShowArchivedAppointments(value => !value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">{showArchivedAppointments ? "عرض الحجوزات النشطة" : `الأرشيف (${archivedAppointmentIds.length})`}</button>{!showArchivedAppointments && oldAppointmentIds.length > 0 && <button onClick={() => void archiveOldAppointments()} className="rounded-xl bg-amber-700 px-3 py-2 text-xs font-bold text-white">أرشفة القديمة ({oldAppointmentIds.length})</button>}</div>
              </div>
              {visibleAppointments.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 py-8 text-center text-slate-500">لا توجد حجوزات حتى الآن.</p>
              ) : (
                <div className="space-y-4">
                  {visibleAppointments.map((item) => (
                    <article id={"appointment-" + item.id} key={item.id} className="rounded-2xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-extrabold text-slate-900">طلب حجز موعد</p>
                          <p className="mt-1 text-sm text-slate-600">
                            {new Date(item.appointment_date + "T12:00:00").toLocaleDateString("ar-LY", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                            {" · "}{item.appointment_time.slice(0, 5)}
                          </p>
                          {item.notes && <p className="mt-2 text-sm text-slate-500">ملاحظات المريض: {item.notes}</p>}
                        </div>
                        <span className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${item.status === "confirmed" ? "bg-emerald-50 text-emerald-700" : item.status === "completed" ? "bg-violet-50 text-violet-700" : item.status === "rejected" ? "bg-rose-50 text-rose-700" : item.status === "cancelled" ? "bg-slate-100 text-slate-700" : item.status === "rescheduled" ? "bg-sky-50 text-sky-700" : "bg-amber-50 text-amber-700"}`}>
                          {item.status === "confirmed" ? "مؤكد" : item.status === "rejected" ? "مرفوض" : item.status === "rescheduled" ? "تم تغيير الموعد" : item.status === "completed" ? "مكتمل" : item.status === "cancelled" ? "ملغي" : "بانتظار القرار"}
                        </span>
                      </div>
                      {(item.status || "pending") === "pending" && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button onClick={() => setConfirmation({ title: "تأكيد الحجز", message: "هل أنت متأكد من قبول هذا الحجز وتأكيد الموعد للمريض؟", confirmLabel: "نعم، قبول الحجز", tone: "success", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "confirmed"); } })} disabled={appointmentBusy === item.id} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">✓ قبول وتأكيد</button>
                          
                          <button onClick={() => setConfirmation({ title: "رفض الحجز", message: "هل أنت متأكد من رفض طلب الحجز؟ سيتم إبلاغ المريض بتحديث الحالة.", confirmLabel: "نعم، رفض الحجز", tone: "danger", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "rejected"); } })} disabled={appointmentBusy === item.id} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50">رفض الحجز</button>
                        </div>
                      )}
                      {item.status === "confirmed" && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button onClick={() => setConfirmation({ title: "إنهاء الموعد", message: "هل تم تقديم الخدمة بالفعل؟ سيتم نقل الموعد إلى سجل المواعيد المكتملة.", confirmLabel: "نعم، تم إكمال الموعد", tone: "success", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "completed"); } })} disabled={appointmentBusy === item.id} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-700">✓ تسجيل الموعد كمكتمل</button>
                          <button onClick={() => { setRescheduleTarget(item.id); setNewDate(item.appointment_date); setNewTime(item.appointment_time.slice(0, 5)); }} disabled={appointmentBusy === item.id} className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50">اقتراح موعد بديل</button>
                        </div>
                      )}
                      <div className="mt-4 flex flex-wrap gap-2">{archivedAppointmentIds.includes(item.id) ? <button onClick={() => void restoreAppointmentFromArchive(item.id)} className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-800">استعادة إلى القائمة</button> : item.appointment_date < archiveCutoffDate && ["cancelled", "rejected", "completed"].includes(item.status || "") ? <button onClick={() => void supabase.from("appointment_archives").insert({ user_id: userId, appointment_id: item.id }).then(({ error: archiveError }) => { if (archiveError) setError("تعذر أرشفة الحجز: " + archiveError.message); else { setArchivedAppointmentIds(current => [...current, item.id]); setMessage("تمت أرشفة الحجز مع الاحتفاظ بسجله."); } })} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800">أرشفة الحجز</button> : null}<Link to={"/chat/" + item.id} className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-extrabold text-teal-800 hover:bg-teal-100">💬 محادثة المريض</Link></div>
                      {rescheduleTarget === item.id && (
                        <div className="mt-4 rounded-xl bg-sky-50 p-4">
                          <p className="mb-3 font-bold text-sky-900">حدد الموعد البديل</p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label className="block text-sm font-extrabold text-slate-700">
                              التاريخ الجديد
                              <span className="dw-picker-field mt-2">
                                <CalendarDays className="dw-picker-icon text-teal-700" size={20} />
                                <input aria-label="التاريخ الجديد" type="date" min={new Date().toISOString().slice(0, 10)} value={newDate} onChange={(e) => setNewDate(e.target.value)} className="dw-native-picker" />
                              </span>
                            </label>
                            <label className="block text-sm font-extrabold text-slate-700">
                              الوقت الجديد
                              <span className="dw-picker-field mt-2">
                                <Clock3 className="dw-picker-icon text-teal-700" size={20} />
                                <input aria-label="الوقت الجديد" type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className="dw-native-picker" />
                              </span>
                            </label>
                          </div>
                          <div className="mt-3 flex gap-2">
                            <button onClick={() => void rescheduleAppointment(item.id)} disabled={appointmentBusy === item.id} className="rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{appointmentBusy === item.id ? "جارٍ الحفظ..." : "حفظ الموعد الجديد"}</button>
                            <button onClick={() => setRescheduleTarget(null)} className="rounded-xl border bg-white px-4 py-2.5 text-sm font-bold text-slate-600">إلغاء</button>
                          </div>
                          <p className="mt-2 text-xs leading-5 text-sky-800">سيصل للمريض اقتراح الموعد الجديد، ولن يصبح مؤكداً إلا بعد موافقته.</p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white rounded-3xl border shadow-sm p-6 md:p-8 mb-8">
              <div className="mb-6">
                <p className="text-teal-700 font-bold text-sm">
                  إعدادات العيادة
                </p>
                <h2 className="text-2xl font-extrabold mt-1">
                  إضافة فترة عمل جديدة
                </h2>
                <p className="text-slate-500 text-sm mt-2">
                  حدد يوم وساعات استقبال المرضى ومدة كل موعد.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <label className="font-bold text-sm">
                  يوم العمل
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="block w-full mt-2 border border-slate-200 rounded-xl p-3 bg-white"
                  >
                    {days.map((name, index) => (
                      <option key={index} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-bold text-sm">
                  مدة الموعد
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="block w-full mt-2 border border-slate-200 rounded-xl p-3 bg-white"
                  >
                    <option value="30">30 دقيقة</option>
                    <option value="45">45 دقيقة</option>
                    <option value="60">60 دقيقة</option>
                  </select>
                </label>

                <label className="font-bold text-sm">
                  بداية الدوام
                  <input
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="block w-full mt-2 border border-slate-200 rounded-xl p-3"
                  />
                </label>

                <label className="font-bold text-sm">
                  نهاية الدوام
                  <input
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="block w-full mt-2 border border-slate-200 rounded-xl p-3"
                  />
                </label>
              </div>

              <button
                onClick={addSchedule}
                disabled={saving}
                className="w-full mt-6 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl py-3 font-bold"
              >
                {saving ? "جاري الحفظ..." : "+ إضافة فترة العمل"}
              </button>
            </section>

            <section className="bg-white rounded-3xl border shadow-sm p-6 md:p-8">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <p className="text-teal-700 font-bold text-sm">
                    جدول العيادة
                  </p>
                  <h2 className="text-2xl font-extrabold mt-1">
                    أوقات العمل الحالية
                  </h2>
                </div>
                <span className="bg-teal-50 text-teal-800 rounded-full px-3 py-1 text-sm font-bold">
                  {schedules.length} فترة
                </span>
              </div>

              {schedules.length === 0 ? (
                <p className="text-center text-slate-500 py-8">
                  لم تتم إضافة أوقات عمل حتى الآن.
                </p>
              ) : (
                <div className="space-y-3">
                  {schedules.map((item) => (
                    <article
                      key={item.id}
                      className="border border-slate-200 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-4"
                    >
                      <div>
                        <h3 className="font-extrabold text-lg">
                          {days[item.day_of_week]}
                        </h3>
                        <p className="text-slate-600 mt-1">
                          {item.start_time.slice(0, 5)} –{" "}
                          {item.end_time.slice(0, 5)}
                        </p>
                        <p className="text-sm text-teal-700 mt-1">
                          مدة الموعد: {item.slot_duration_minutes} دقيقة
                        </p>
                      </div>

                      <button
                        onClick={() => setConfirmation({ title: "حذف فترة العمل", message: "هل أنت متأكد من حذف فترة العمل هذه؟", confirmLabel: "نعم، حذف الفترة", tone: "danger", action: () => { setConfirmation(null); void deleteSchedule(item.id); } })}
                        className="text-red-600 border border-red-200 rounded-xl px-4 py-2 font-bold hover:bg-red-50"
                      >
                        حذف الفترة
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <ConfirmationDialog open={!!confirmation} title={confirmation?.title || ""} message={confirmation?.message || ""} confirmLabel={confirmation?.confirmLabel} tone={confirmation?.tone} busy={loggingOut || !!appointmentBusy} onConfirm={() => confirmation?.action()} onCancel={() => setConfirmation(null)} />

      <footer className="text-center text-slate-400 text-sm py-8">
        Dental World © {new Date().getFullYear()} – عالم طب الأسنان
      </footer>
    </main>
  );
                                        }
    
