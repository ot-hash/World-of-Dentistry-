import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmationDialog from "../components/ConfirmationDialog";
import ProfileSettingsMenu from "../components/ProfileSettingsMenu";
import SupportCenter from "../components/SupportCenter";
import { Bell, X, CalendarDays, Clock3, Trash2, Plus, Timer, CheckCircle2, XCircle, CalendarClock, Archive, RotateCcw, Pencil, Save, Tag, Percent } from "lucide-react";

type Schedule = {
  id: string;
  dentist_id: string;
  day_of_week: number;
  start_date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  is_active: boolean;
};

type DentistOffer = {
  id: string;
  dentist_id: string;
  service_name: string;
  description: string | null;
  original_price: number;
  offer_price: number;
  starts_at: string;
  ends_at: string;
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
  metadata?: Record<string, unknown> | null;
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

function formatScheduleTime(value: string) {
  const [hour, minute] = value.slice(0, 5).split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString("ar-LY", {
    hour: "numeric", minute: "2-digit",
  });
}


function formatAppointmentDate(value: string) {
  return new Date(value + "T00:00:00").toLocaleDateString("ar-LY", {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
}

function appointmentIsPast(item: Appointment) {
  const scheduled = new Date(item.appointment_date + "T" + item.appointment_time.slice(0, 5) + ":00");
  return scheduled.getTime() < Date.now();
}

function localDateInputValue() {
  const now = new Date();
  return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
}

function appointmentStatusLabel(status: string | null) {
  switch (status) {
    case "pending": return "طلب جديد";
    case "confirmed": return "موعد مؤكد";
    case "rescheduled": return "بانتظار موافقة المريض";
    case "rejected": return "مرفوض";
    case "cancelled": return "ملغي";
    case "completed": return "مكتمل";
    default: return "غير محدد";
  }
}

function appointmentStatusClass(status: string | null) {
  switch (status) {
    case "pending": return "border-amber-200 bg-amber-50 text-amber-800";
    case "confirmed": return "border-teal-200 bg-teal-50 text-teal-800";
    case "rescheduled": return "border-blue-200 bg-blue-50 text-blue-800";
    case "rejected": return "border-rose-200 bg-rose-50 text-rose-700";
    case "cancelled": return "border-slate-200 bg-slate-100 text-slate-600";
    case "completed": return "border-emerald-200 bg-emerald-50 text-emerald-800";
    default: return "border-slate-200 bg-slate-50 text-slate-600";
  }
}

export default function DentistSchedule() {
  const navigate = useNavigate();
  const location = useLocation();

  const [userId, setUserId] = useState("");
  const [dentistId, setDentistId] = useState("");
  const [dentistName, setDentistName] = useState("");
  const [dentistAvatar, setDentistAvatar] = useState<string | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [offers, setOffers] = useState<DentistOffer[]>([]);
  const [offerService, setOfferService] = useState("");
  const [offerDescription, setOfferDescription] = useState("");
  const [offerOriginalPrice, setOfferOriginalPrice] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerEndsAt, setOfferEndsAt] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
  const [offerBusy, setOfferBusy] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [blockedPatientIds, setBlockedPatientIds] = useState<string[]>([]);
  const [rescheduleTarget, setRescheduleTarget] = useState<string | null>(null);
  const [newDate, setNewDate] = useState("");
  const [newTime, setNewTime] = useState("10:00");
  const [appointmentBusy, setAppointmentBusy] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([]);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [archivedAppointmentIds, setArchivedAppointmentIds] = useState<string[]>([]);
  const [showArchivedAppointments, setShowArchivedAppointments] = useState(false);
  const [deleteAppointmentTarget, setDeleteAppointmentTarget] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; tone: "danger" | "success"; action: () => void } | null>(null);

  const [selectedDays, setSelectedDays] = useState<string[]>(["0"]);
  const [periodStart, setPeriodStart] = useState(localDateInputValue());
  const [periodEnd, setPeriodEnd] = useState(() => { const date = new Date(); date.setMonth(date.getMonth() + 1); return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); });
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [duration, setDuration] = useState("30");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scheduleBusyId, setScheduleBusyId] = useState<string | null>(null);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState("09:00");
  const [editEnd, setEditEnd] = useState("17:00");
  const [editDuration, setEditDuration] = useState("30");
  const [editActive, setEditActive] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const unreadCount = notifications.filter(
    (item) => !item.is_read
  ).length;
  const archiveCutoff = new Date(); archiveCutoff.setDate(archiveCutoff.getDate() - 30);
  const archiveCutoffDate = `${archiveCutoff.getFullYear()}-${String(archiveCutoff.getMonth() + 1).padStart(2, "0")}-${String(archiveCutoff.getDate()).padStart(2, "0")}`;
  const oldAppointmentIds = appointments.filter(item => ["cancelled", "rejected", "completed"].includes(item.status || "") && !archivedAppointmentIds.includes(item.id)).map(item => item.id);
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
      .select("id,full_name,image_url")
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
    setDentistAvatar(dentist.image_url || null);
    const [blockResult, appointmentResult, archiveResult, scheduleResult, notificationResult, offerResult] = await Promise.all([
      supabase.from("user_blocks").select("blocked_user_id").eq("scope", "dentist_patient").eq("dentist_id", dentist.id).is("revoked_at", null),
      supabase.from("appointments").select("id,patient_id,clinic_id,appointment_date,appointment_time,status,notes")
        .eq("dentist_id", dentist.id).order("appointment_date", { ascending: true }).order("appointment_time", { ascending: true }),
      supabase.from("appointment_archives").select("appointment_id").eq("user_id", authData.user.id),
      supabase.from("dentist_working_hours").select("*").eq("dentist_id", dentist.id).order("day_of_week").order("start_time"),
      supabase.from("notifications").select("id,title,message,type,appointment_id,is_read,created_at")
        .eq("user_id", authData.user.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("dentist_offers").select("id,dentist_id,service_name,description,original_price,offer_price,starts_at,ends_at,is_active").eq("dentist_id", dentist.id).order("created_at", { ascending: false }),
    ]);

    if (blockResult.error) setError("تعذر تحميل قائمة الحظر: " + blockResult.error.message);
    else setBlockedPatientIds((blockResult.data || []).map((row: { blocked_user_id: string }) => row.blocked_user_id));

    if (appointmentResult.error) setError("تعذر تحميل الحجوزات: " + appointmentResult.error.message);
    else setAppointments((appointmentResult.data || []) as Appointment[]);

    if (archiveResult.error) setError("تعذر تحميل الأرشيف: " + archiveResult.error.message);
    else setArchivedAppointmentIds((archiveResult.data || []).map((row: { appointment_id: string }) => row.appointment_id));

    if (scheduleResult.error) setError("تعذر تحميل جدول العمل: " + scheduleResult.error.message);
    else setSchedules((scheduleResult.data || []) as Schedule[]);

    if (!notificationResult.error) {
      setNotifications((notificationResult.data || []) as Notification[]);
      setSelectedNotifications(current => current.filter(id => (notificationResult.data || []).some(item => item.id === id)));
    }
    if (offerResult.error) setError("تعذر تحميل العروض: " + offerResult.error.message);
    else setOffers((offerResult.data || []) as DentistOffer[]);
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

  async function togglePatientBlock(item: Appointment) {
    const blocked = blockedPatientIds.includes(item.patient_id);
    if (blocked) {
      const { data, error: updateError } = await supabase.from("user_blocks").update({ revoked_at: new Date().toISOString(), revoked_by: userId })
        .eq("scope", "dentist_patient").eq("dentist_id", dentistId).eq("blocked_user_id", item.patient_id).is("revoked_at", null).select("id");
      if (updateError || !data?.length) setError("تعذر فك الحظر: " + (updateError?.message || "لم يتم تحديث السجل."));
      else { setBlockedPatientIds(current => current.filter(id => id !== item.patient_id)); setMessage("تم فك حظر هذا المريض عن عيادتك."); }
      return;
    }
    const reason = window.prompt("سبب حظر هذا المريض (مثلاً: طلبات وهمية أو إساءة متكررة):");
    if (!reason || reason.trim().length < 3) return;
    const { error: insertError } = await supabase.from("user_blocks").insert({ blocker_user_id: userId, blocked_user_id: item.patient_id, dentist_id: dentistId, scope: "dentist_patient", reason: reason.trim() });
    if (insertError) setError("تعذر حظر المريض: " + insertError.message);
    else { setBlockedPatientIds(current => [...current, item.patient_id]); setMessage("تم حظر هذا المريض من الحجز والتواصل معك فقط."); }
  }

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
    if (item.type.startsWith("subscription_")) { navigate("/clinic-portal"); return; }
    if (item.type.startsWith("dentist_application_")) { navigate("/dentist/schedule"); return; }
    if (item.type === "chat_message" && item.appointment_id) { navigate("/chat/" + item.appointment_id); return; }
    if (item.type.startsWith("support_ticket")) {
      await deleteNotification(item.id);
      const ticketId = String(item.metadata?.ticket_id || "");
      navigate("/dentist/schedule?section=support" + (ticketId ? "&ticket_id=" + encodeURIComponent(ticketId) : ""));
      return;
    }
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


  async function archiveAppointment(id: string) {
    const { error: archiveError } = await supabase.from("appointment_archives").upsert({ user_id: userId, appointment_id: id }, { onConflict: "user_id,appointment_id" });
    if (archiveError) setError("تعذر أرشفة الحجز: " + archiveError.message);
    else { setArchivedAppointmentIds(current => [...new Set([...current, id])]); setMessage("تمت أرشفة الحجز."); }
  }

  async function deleteAppointment(id: string) {
    const { data, error: deleteError } = await supabase.from("appointments").delete().eq("id", id).eq("dentist_id", dentistId).in("status", ["completed", "cancelled", "rejected"]).select("id");
    if (deleteError) setError("تعذر حذف الحجز: " + deleteError.message);
    else if (!data?.length) setError("لم يُحذف الحجز؛ يمكن حذف الحجوزات المكتملة أو الملغاة أو المرفوضة فقط.");
    else { setAppointments(current => current.filter(item => item.id !== id)); setArchivedAppointmentIds(current => current.filter(item => item !== id)); setMessage("تم حذف الحجز نهائياً."); }
    setDeleteAppointmentTarget(null);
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
    if (status === "completed" && (currentAppointment.status !== "confirmed" || !appointmentIsPast(currentAppointment))) {
      setError("لا يمكن تسجيل الموعد كمكتمل قبل حلول موعده وانتهائه.");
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
    if (!periodStart || !periodEnd || periodEnd < periodStart) {
      setError("يرجى تحديد فترة تاريخية صحيحة، ويجب أن يكون تاريخ النهاية بعد البداية.");
      return;
    }
    if (!selectedDays.length) {
      setError("اختر يوماً واحداً على الأقل من أيام الأسبوع.");
      return;
    }
    if (start >= end) {
      setError("وقت نهاية الدوام يجب أن يكون بعد وقت البداية.");
      return;
    }
    const selectedDayNumbers = selectedDays.map(Number);
    const overlaps = schedules.some(item =>
      selectedDayNumbers.includes(item.day_of_week) &&
      periodStart <= item.end_date && periodEnd >= item.start_date &&
      start < item.end_time && end > item.start_time
    );
    if (overlaps) {
      setError("يوجد تداخل مع فترة عمل محفوظة في أحد الأيام وضمن نطاق التواريخ المحدد.");
      return;
    }
    setSaving(true);
    const rows = selectedDayNumbers.map(day_of_week => ({
      dentist_id: dentistId,
      day_of_week,
      start_date: periodStart,
      end_date: periodEnd,
      start_time: start,
      end_time: end,
      slot_duration_minutes: Number(duration),
      is_active: true,
    }));
    const { error: insertError } = await supabase.from("dentist_working_hours").insert(rows);
    if (insertError) setError("تعذرت إضافة الفترة: " + insertError.message);
    else {
      setMessage("تم حفظ فترة العمل وأيامها المحددة بنجاح.");
      await loadData();
    }
    setSaving(false);
  }

  function beginEditSchedule(item: Schedule) {
    setEditingScheduleId(item.id);
    setEditStart(item.start_time.slice(0, 5));
    setEditEnd(item.end_time.slice(0, 5));
    setEditDuration(String(item.slot_duration_minutes));
    setEditActive(item.is_active);
    setError("");
    setMessage("");
  }

  async function saveScheduleEdit(item: Schedule) {
    if (!dentistId || scheduleBusyId) return;
    setError("");
    setMessage("");
    if (editStart >= editEnd) {
      setError("وقت نهاية الدوام يجب أن يكون بعد وقت البداية.");
      return;
    }
    const durationMinutes = Number(editDuration);
    if (![30, 45, 60].includes(durationMinutes)) {
      setError("اختر مدة موعد صحيحة.");
      return;
    }
    if (editActive) {
      const overlaps = schedules.some(other =>
        other.id !== item.id &&
        other.is_active &&
        other.day_of_week === item.day_of_week &&
        item.start_date <= other.end_date &&
        item.end_date >= other.start_date &&
        editStart < other.end_time &&
        editEnd > other.start_time
      );
      if (overlaps) {
        setError("تتداخل هذه الساعات مع فترة عمل أخرى في اليوم نفسه. عدّل الفترة الأخرى أولاً.");
        return;
      }
    }

    setScheduleBusyId(item.id);
    try {
      const { data, error: updateError } = await supabase
        .from("dentist_working_hours")
        .update({
          start_time: editStart,
          end_time: editEnd,
          slot_duration_minutes: durationMinutes,
          is_active: editActive,
        })
        .eq("id", item.id)
        .eq("dentist_id", dentistId)
        .select("id")
        .maybeSingle();

      if (updateError) {
        setError("تعذر تعديل فترة العمل: " + updateError.message);
      } else if (!data) {
        setError("لم يتم تعديل الفترة. تحقق من صلاحيات الحساب ثم أعد المحاولة.");
      } else {
        setSchedules(current => current.map(row => row.id === item.id
          ? { ...row, start_time: editStart, end_time: editEnd, slot_duration_minutes: durationMinutes, is_active: editActive }
          : row));
        setEditingScheduleId(null);
        setMessage(editActive
          ? "تم تعديل ساعات " + days[item.day_of_week] + " بنجاح، وستظهر الأوقات الجديدة للمرضى."
          : "تم إيقاف العمل يوم " + days[item.day_of_week] + " لهذه الفترة، ولن تظهر مواعيده الجديدة للمرضى.");
      }
    } finally {
      setScheduleBusyId(null);
    }
  }

  async function addOffer() {
    if (!dentistId || offerBusy) return;
    const originalPrice = Number(offerOriginalPrice);
    const discountedPrice = Number(offerPrice);
    const endDate = new Date(offerEndsAt);
    if (offerService.trim().length < 2 || !Number.isFinite(originalPrice) || !Number.isFinite(discountedPrice) || originalPrice <= 0 || discountedPrice < 0 || discountedPrice >= originalPrice || !offerEndsAt || Number.isNaN(endDate.getTime()) || endDate <= new Date()) {
      setError("راجع بيانات العرض: اكتب الخدمة وسعراً صحيحاً أقل من السعر الأصلي وحدد تاريخ انتهاء مستقبلياً.");
      return;
    }
    setOfferBusy(true); setError(""); setMessage("");
    try {
      const { data, error: insertError } = await supabase.from("dentist_offers").insert({
        dentist_id: dentistId,
        service_name: offerService.trim(),
        description: offerDescription.trim() || null,
        original_price: originalPrice,
        offer_price: discountedPrice,
        starts_at: new Date().toISOString(),
        ends_at: endDate.toISOString(),
        is_active: true,
      }).select("id,dentist_id,service_name,description,original_price,offer_price,starts_at,ends_at,is_active").single();
      if (insertError) setError("تعذر نشر العرض: " + insertError.message);
      else {
        setOffers(current => [data as DentistOffer, ...current]);
        setOfferService(""); setOfferDescription(""); setOfferOriginalPrice(""); setOfferPrice("");
        setMessage("تم نشر العرض، وسيظهر للمرضى خلال مدة صلاحيته.");
      }
    } finally { setOfferBusy(false); }
  }

  async function toggleOffer(item: DentistOffer) {
    if (offerBusy) return;
    setOfferBusy(true); setError(""); setMessage("");
    try {
      const { error: updateError } = await supabase.from("dentist_offers")
        .update({ is_active: !item.is_active }).eq("id", item.id).eq("dentist_id", dentistId);
      if (updateError) setError("تعذر تحديث العرض: " + updateError.message);
      else {
        setOffers(current => current.map(offer => offer.id === item.id ? { ...offer, is_active: !item.is_active } : offer));
        setMessage(item.is_active ? "تم إيقاف العرض ولن يظهر للمرضى." : "تم تفعيل العرض.");
      }
    } finally { setOfferBusy(false); }
  }

  async function deleteOffer(id: string) {
    if (offerBusy) return;
    setOfferBusy(true); setError(""); setMessage("");
    try {
      const { error: deleteError } = await supabase.from("dentist_offers").delete().eq("id", id).eq("dentist_id", dentistId);
      if (deleteError) setError("تعذر حذف العرض: " + deleteError.message);
      else { setOffers(current => current.filter(item => item.id !== id)); setMessage("تم حذف العرض."); }
    } finally { setOfferBusy(false); }
  }

  async function deleteSchedule(id: string) {
    if (!dentistId || scheduleBusyId) return;
    setError("");
    setMessage("");
    setScheduleBusyId(id);
    try {
      const { error: deleteError } = await supabase
        .from("dentist_working_hours")
        .delete()
        .eq("id", id)
        .eq("dentist_id", dentistId);

      if (deleteError) {
        setError("تعذر حذف الفترة: " + deleteError.message);
      } else {
        setSchedules((current) => current.filter((item) => item.id !== id));
        setMessage("تم حذف فترة العمل بنجاح.");
      }
    } finally {
      setScheduleBusyId(null);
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

            <ProfileSettingsMenu role="dentist" userId={userId} fullName={dentistName} avatarUrl={dentistAvatar} />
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

            <section id="appointments" className="mb-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-l from-white to-teal-50/70 px-5 py-5 md:px-7">
                <div>
                  <p className="text-sm font-extrabold text-teal-700">متابعة المرضى</p>
                  <h2 className="mt-1 text-2xl font-black text-slate-900">إدارة الحجوزات</h2>
                  <p className="mt-1 text-sm text-slate-500">راجع طلبات المرضى وأكّد المواعيد أو اقترح موعداً بديلاً.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!showArchivedAppointments && oldAppointmentIds.length > 0 && (
                    <button type="button" onClick={() => void archiveOldAppointments()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50">
                      <Archive size={15}/> أرشفة الحجوزات القديمة ({oldAppointmentIds.length})
                    </button>
                  )}
                  <button type="button" onClick={() => setShowArchivedAppointments(value => !value)} className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-3 py-2.5 text-xs font-extrabold text-teal-800 hover:bg-teal-50">
                    {showArchivedAppointments ? <RotateCcw size={15}/> : <Archive size={15}/>}
                    {showArchivedAppointments ? "العودة للحجوزات الحالية" : "عرض الأرشيف"}
                  </button>
                </div>
              </div>

              <div className="space-y-4 p-4 md:p-6">
                {visibleAppointments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
                    <CalendarDays className="mx-auto mb-3 text-teal-600" size={32}/>
                    <p className="font-extrabold text-slate-700">{showArchivedAppointments ? "لا توجد حجوزات مؤرشفة" : "لا توجد حجوزات حتى الآن"}</p>
                    <p className="mt-2 text-sm text-slate-500">{showArchivedAppointments ? "ستظهر هنا الحجوزات القديمة التي قمت بأرشفتها." : "عندما يطلب أحد المرضى موعداً، سيظهر طلبه هنا لتتمكن من مراجعته."}</p>
                  </div>
                ) : visibleAppointments.map(item => (
                  <article id={"appointment-" + item.id} key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-200 md:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-extrabold text-teal-700">حجز رقم {item.id.slice(0, 8)}</p>
                        <h3 className="mt-1 text-lg font-black text-slate-900">{formatAppointmentDate(item.appointment_date)}</h3>
                        <p className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-600">
                          <Clock3 size={16} className="text-teal-700"/>
                          <span dir="ltr">{formatScheduleTime(item.appointment_time)}</span>
                        </p>
                      </div>
                      <span className={"inline-flex rounded-full border px-3 py-1.5 text-xs font-extrabold " + appointmentStatusClass(item.status)}>
                        {appointmentStatusLabel(item.status)}
                      </span>
                    </div>

                    {item.notes && (
                      <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <p className="text-xs font-extrabold text-slate-500">ملاحظات المريض</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{item.notes}</p>
                      </div>
                    )}

                    {showArchivedAppointments ? (
                      <button type="button" onClick={() => void restoreAppointmentFromArchive(item.id)} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-extrabold text-teal-800 hover:bg-teal-100">
                        <RotateCcw size={16}/> استعادة إلى الحجوزات الحالية
                      </button>
                    ) : (
                      <>
                        {item.status === "pending" && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button type="button" disabled={appointmentBusy === item.id} onClick={() => setConfirmation({ title: "تأكيد قبول الحجز", message: "سيتم تأكيد هذا الموعد وإبلاغ المريض فوراً. هل تريد المتابعة؟", confirmLabel: "نعم، قبول الحجز", tone: "success", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "confirmed"); } })} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-teal-800 disabled:opacity-50">
                              <CheckCircle2 size={17}/> قبول الحجز
                            </button>
                            <button type="button" disabled={appointmentBusy === item.id} onClick={() => setConfirmation({ title: "رفض طلب الحجز", message: "سيتم رفض الطلب وإبلاغ المريض. هل أنت متأكد؟", confirmLabel: "نعم، رفض الطلب", tone: "danger", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "rejected"); } })} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-extrabold text-rose-700 hover:bg-rose-100 disabled:opacity-50">
                              <XCircle size={17}/> رفض الطلب
                            </button>
                          </div>
                        )}

                        {item.status === "confirmed" && (
                          <div className="mt-4">
                            <button type="button" disabled={appointmentBusy === item.id} onClick={() => { setRescheduleTarget(rescheduleTarget === item.id ? null : item.id); setNewDate(""); setNewTime("10:00"); }} className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-extrabold text-blue-800 hover:bg-blue-100 disabled:opacity-50">
                              <CalendarClock size={17}/> تغيير الموعد
                            </button>
                            {rescheduleTarget === item.id && (
                              <div className="mt-3 grid gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
                                <label className="block text-xs font-extrabold text-slate-700">
                                  التاريخ الجديد
                                  <input type="date" min={localDateInputValue()} value={newDate} onChange={event => setNewDate(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold"/>
                                </label>
                                <label className="block text-xs font-extrabold text-slate-700">
                                  الوقت الجديد
                                  <input type="time" value={newTime} onChange={event => setNewTime(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold"/>
                                </label>
                                <button type="button" disabled={appointmentBusy === item.id || !newDate || !newTime} onClick={() => void rescheduleAppointment(item.id)} className="min-h-11 rounded-xl bg-blue-700 px-4 py-2 text-sm font-extrabold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                                  إرسال الموعد الجديد
                                </button>
                                <button type="button" onClick={() => setRescheduleTarget(null)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-extrabold text-slate-600 hover:bg-slate-50">
                                  إلغاء
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {item.status === "confirmed" && appointmentIsPast(item) && (
                          <button type="button" disabled={appointmentBusy === item.id} onClick={() => setConfirmation({ title: "تسجيل الموعد كمكتمل", message: "هل تؤكد أن الزيارة تمت بالفعل؟ سيصبح بإمكان المريض تقييم الطبيب بعد إكمال الموعد.", confirmLabel: "نعم، تم إكمال الزيارة", tone: "success", action: () => { setConfirmation(null); void updateAppointmentStatus(item.id, "completed"); } })} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50">
                            <CheckCircle2 size={17}/> تأكيد إكمال الزيارة
                          </button>
                        )}

                        {item.status === "rescheduled" && (
                          <p className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm font-bold leading-6 text-blue-800">
                            تم إرسال موعد بديل للمريض. لن يتم اعتماد التغيير إلا بعد موافقة المريض من حسابه.
                          </p>
                        )}
                        {["completed", "cancelled", "rejected"].includes(item.status || "") && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button type="button" onClick={() => void archiveAppointment(item.id)} className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-extrabold text-amber-800"><Archive size={16}/> أرشفة الحجز</button>
                            <button type="button" onClick={() => setDeleteAppointmentTarget(item.id)} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-extrabold text-rose-700"><Trash2 size={16}/> حذف الحجز</button>
                          </div>
                        )}
                        <Link to={"/chat/" + item.id} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-extrabold text-slate-700 hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800">
                          فتح محادثة الحجز
                        </Link>
                        <button type="button" onClick={() => void togglePatientBlock(item)} className={"mr-2 mt-4 inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-extrabold "+(blockedPatientIds.includes(item.patient_id)?"border-emerald-200 bg-emerald-50 text-emerald-700":"border-rose-200 bg-rose-50 text-rose-700")}>
                          {blockedPatientIds.includes(item.patient_id) ? "فك حظر المريض" : "حظر المريض"}
                        </button>
                      </>
                    )}
                  </article>
                ))}
              </div>
            </section>

            <section className="mb-8 overflow-hidden rounded-3xl border border-teal-100 bg-white shadow-sm">
              <div className="bg-gradient-to-l from-[#073b3b] via-teal-800 to-cyan-700 px-6 py-6 text-white md:px-8">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10"><CalendarDays size={24}/></span>
                  <div>
                    <p className="text-xs font-extrabold tracking-wide text-teal-100">إعداد جدولك الأسبوعي</p>
                    <h2 className="mt-1 text-2xl font-black">إضافة فترة عمل جديدة</h2>
                  </div>
                </div>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-teal-50">حدد بداية ونهاية فترة العمل، ثم اختر أيام الأسبوع وساعات استقبال المرضى ومدة الموعد. ستظهر للمريض الأيام الواقعة داخل هذه الفترة فقط.</p>
              </div>

              <div className="p-5 md:p-8">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <label className="block text-sm font-extrabold text-slate-700">
                    <span className="mb-2 block">بداية فترة العمل</span>
                    <span className="dw-picker-field"><CalendarDays className="dw-picker-icon text-teal-700" size={20}/><input aria-label="بداية فترة العمل" type="date" min={localDateInputValue()} value={periodStart} onChange={event => { setPeriodStart(event.target.value); if (periodEnd < event.target.value) setPeriodEnd(event.target.value); }} className="dw-native-picker"/></span>
                  </label>
                  <label className="block text-sm font-extrabold text-slate-700">
                    <span className="mb-2 block">نهاية فترة العمل</span>
                    <span className="dw-picker-field"><CalendarDays className="dw-picker-icon text-teal-700" size={20}/><input aria-label="نهاية فترة العمل" type="date" min={periodStart || localDateInputValue()} value={periodEnd} onChange={event => setPeriodEnd(event.target.value)} className="dw-native-picker"/></span>
                  </label>
                  <fieldset className="md:col-span-2">
                    <legend className="mb-3 text-sm font-extrabold text-slate-700">أيام العمل خلال هذه الفترة (يمكن اختيار أكثر من يوم)</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {days.map((name, index) => <label key={index} className={"flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold transition " + (selectedDays.includes(String(index)) ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-200 bg-white text-slate-600")}>
                        <input type="checkbox" checked={selectedDays.includes(String(index))} onChange={event => setSelectedDays(current => event.target.checked ? [...current, String(index)] : current.filter(value => value !== String(index)))} className="h-4 w-4 accent-teal-700"/>
                        {name}
                      </label>)}
                    </div>
                  </fieldset>
                  <label className="block text-sm font-extrabold text-slate-700">
                    <span className="mb-2 block">مدة الموعد</span>
                    <span className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-gradient-to-l from-white to-teal-50 px-4 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/10">
                      <Timer className="shrink-0 text-teal-700" size={19}/>
                      <select value={duration} onChange={(e) => setDuration(e.target.value)} className="w-full bg-transparent py-3 font-bold text-slate-800 outline-none">
                        <option value="30">30 دقيقة</option>
                        <option value="45">45 دقيقة</option>
                        <option value="60">60 دقيقة</option>
                      </select>
                    </span>
                  </label>

                  <label className="block text-sm font-extrabold text-slate-700">
                    <span className="mb-2 block">بداية الدوام</span>
                    <span className="dw-picker-field">
                      <Clock3 className="dw-picker-icon text-teal-700" size={20}/>
                      <input aria-label="بداية الدوام" type="time" value={start} onChange={(e) => setStart(e.target.value)} className="dw-native-picker" />
                    </span>
                  </label>

                  <label className="block text-sm font-extrabold text-slate-700">
                    <span className="mb-2 block">نهاية الدوام</span>
                    <span className="dw-picker-field">
                      <Clock3 className="dw-picker-icon text-teal-700" size={20}/>
                      <input aria-label="نهاية الدوام" type="time" min={start} value={end} onChange={(e) => setEnd(e.target.value)} className="dw-native-picker" />
                    </span>
                  </label>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-teal-100 bg-teal-50/80 p-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-teal-700 shadow-sm"><CalendarDays size={19}/></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-teal-700">معاينة الفترة</p>
                    <p className="mt-1 font-black text-teal-950">{periodStart} إلى {periodEnd}</p>
                    <p className="mt-1 text-sm font-bold text-teal-900">{selectedDays.map(value => days[Number(value)]).join("، ") || "لم تختر أياماً بعد"}</p>
                    <p className="mt-1 text-xs text-teal-800">{formatScheduleTime(start)} – {formatScheduleTime(end)} · موعد كل {duration} دقيقة</p>
                  </div>
                </div>

                <button onClick={() => void addSchedule()} disabled={saving || !!scheduleBusyId} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-teal-800 to-teal-600 py-3.5 font-black text-white shadow-lg shadow-teal-900/10 transition hover:-translate-y-0.5 hover:from-teal-900 hover:to-teal-700 disabled:cursor-not-allowed disabled:opacity-50">
                  <Plus size={19}/>{saving ? "جارٍ حفظ فترة العمل..." : "إضافة فترة العمل"}
                </button>
              </div>
            </section>

            <section className="mb-8 overflow-hidden rounded-3xl border border-amber-100 bg-white shadow-sm">
              <div className="bg-gradient-to-l from-amber-700 to-orange-500 px-6 py-5 text-white">
                <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><Tag size={22}/></span><div><p className="text-xs font-bold text-amber-100">ميزة اختيارية للطبيب</p><h2 className="text-xl font-black">إدارة العروض والخصومات</h2></div></div>
                <p className="mt-2 text-sm leading-6 text-amber-50">أضف عرضاً حقيقياً على خدمة تقدمها، وحدد السعر وموعد الانتهاء. لن يظهر العرض للمرضى إلا إذا كان مفعلاً وضمن مدته.</p>
              </div>
              <div className="space-y-4 p-5 md:p-7">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-bold text-slate-700">الخدمة أو الإجراء
                    <input value={offerService} onChange={e=>setOfferService(e.target.value)} maxLength={100} placeholder="مثال: حشوة تجميلية" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-amber-500"/>
                  </label>
                  <label className="text-sm font-bold text-slate-700">وصف مختصر (اختياري)
                    <input value={offerDescription} onChange={e=>setOfferDescription(e.target.value)} maxLength={500} placeholder="تفاصيل العرض أو شروطه" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-amber-500"/>
                  </label>
                  <label className="text-sm font-bold text-slate-700">السعر الأصلي (د.ل)
                    <input type="number" min="0.01" step="0.01" value={offerOriginalPrice} onChange={e=>setOfferOriginalPrice(e.target.value)} placeholder="80" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-amber-500"/>
                  </label>
                  <label className="text-sm font-bold text-slate-700">سعر العرض (د.ل)
                    <input type="number" min="0" step="0.01" value={offerPrice} onChange={e=>setOfferPrice(e.target.value)} placeholder="60" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-amber-500"/>
                  </label>
                  <label className="text-sm font-bold text-slate-700 sm:col-span-2">ينتهي العرض في
                    <input type="datetime-local" value={offerEndsAt} onChange={e=>setOfferEndsAt(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-amber-500"/>
                  </label>
                </div>
                <button type="button" onClick={()=>void addOffer()} disabled={offerBusy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-3 font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"><Plus size={18}/>{offerBusy?"جارٍ الحفظ...":"نشر العرض للمرضى"}</button>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2"><h3 className="font-black text-slate-900">عروضك الحالية</h3><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{offers.length} عرض</span></div>
                  {offers.length===0 ? <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">لا توجد عروض حالياً. يمكنك إضافة عرض في أي وقت أو الاستمرار دون عروض.</p> : offers.map(item=><article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4">
                    <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{item.service_name}</b><span className={"rounded-full px-2.5 py-1 text-[10px] font-black "+(item.is_active && new Date(item.ends_at)>new Date()?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{item.is_active && new Date(item.ends_at)>new Date()?"مفعّل":"متوقف أو منتهي"}</span></div><p className="mt-1 text-sm text-slate-600"><span className="line-through">{Number(item.original_price).toFixed(2)} د.ل</span> <b className="mr-2 text-rose-700">{Number(item.offer_price).toFixed(2)} د.ل</b></p><p className="mt-1 text-xs text-slate-400">ينتهي: {new Date(item.ends_at).toLocaleString("ar-LY")}</p>{item.description&&<p className="mt-1 text-xs text-slate-500">{item.description}</p>}</div>
                    <div className="flex shrink-0 gap-2"><button type="button" disabled={offerBusy} onClick={()=>void toggleOffer(item)} className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-50">{item.is_active?"إيقاف":"تفعيل"}</button><button type="button" disabled={offerBusy} onClick={()=>setConfirmation({title:"حذف العرض",message:"سيتم حذف هذا العرض نهائياً من قائمة عروضك.",confirmLabel:"حذف العرض",tone:"danger",action:()=>{setConfirmation(null);void deleteOffer(item.id);}})} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"><Trash2 size={14}/></button></div>
                  </article>)}
                </div>
                <p className="text-xs leading-5 text-slate-500">العرض لا يغيّر سعر الخدمة الأساسي ولا ينشئ حجزاً تلقائياً. تأكد من صحة الأسعار والشروط قبل نشره.</p>
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-teal-700">جدول العيادة</p>
                  <h2 className="mt-1 text-2xl font-black text-slate-900">أوقات العمل الحالية</h2>
                  <p className="mt-1 text-sm text-slate-500">يمكنك تعديل ساعات كل يوم أو إيقافه أو حذفه دون التأثير على الأيام الأخرى.</p>
                </div>
                <span className="rounded-full border border-teal-100 bg-teal-50 px-4 py-2 text-sm font-black text-teal-800">{schedules.length} فترة</span>
              </div>

              {schedules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
                  <CalendarDays className="mx-auto mb-3 text-teal-600" size={30}/>
                  <p className="font-extrabold text-slate-700">لم تتم إضافة أوقات عمل حتى الآن</p>
                  <p className="mt-2 text-sm text-slate-500">أضف أول فترة عمل ليتمكن المرضى من اختيار موعد مناسب.</p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {schedules.map((item) => (
                    <article key={item.id} className="min-w-0 rounded-2xl border border-slate-200 bg-gradient-to-l from-white to-teal-50/60 p-4 transition hover:border-teal-200 hover:shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-black text-slate-900">{days[item.day_of_week]}</h3>
                            <span className={"rounded-full px-2.5 py-1 text-[11px] font-extrabold " + (item.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600")}>{item.is_active ? "نشط للمرضى" : "متوقف"}</span>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-600">{item.start_date === "2000-01-01" && item.end_date === "2099-12-31" ? "جدول سابق مفتوح المدة" : item.start_date + " إلى " + item.end_date}</p>
                          <p className="mt-2 flex items-center gap-2 text-sm font-extrabold text-teal-800"><Clock3 size={16}/><span dir="ltr">{formatScheduleTime(item.start_time)} – {formatScheduleTime(item.end_time)}</span></p>
                          <p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-600"><Timer size={13}/> موعد كل {item.slot_duration_minutes} دقيقة</p>
                        </div>
                        <div className="flex shrink-0 flex-col gap-2">
                          <button type="button" onClick={() => editingScheduleId === item.id ? setEditingScheduleId(null) : beginEditSchedule(item)} disabled={!!scheduleBusyId} className="inline-flex items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs font-extrabold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50">
                            <Pencil size={15}/>{editingScheduleId === item.id ? "إغلاق التعديل" : "تعديل"}
                          </button>
                          <button type="button" onClick={() => setConfirmation({ title: "حذف فترة العمل", message: "هل أنت متأكد من حذف فترة " + days[item.day_of_week] + "؟ لن تتأثر الحجوزات السابقة، لكن لن تظهر أوقات جديدة من هذه الفترة.", confirmLabel: "نعم، حذف الفترة", tone: "danger", action: () => { setConfirmation(null); void deleteSchedule(item.id); } })} disabled={!!scheduleBusyId} aria-label={"حذف فترة " + days[item.day_of_week]} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50">
                            <Trash2 size={15}/>{scheduleBusyId === item.id ? "جارٍ الحذف" : "حذف"}
                          </button>
                        </div>
                      </div>
                      {editingScheduleId === item.id && (
                        <div className="mt-4 space-y-4 rounded-2xl border border-teal-200 bg-white p-4">
                          <p className="text-sm font-black text-slate-800">تعديل دوام يوم {days[item.day_of_week]} فقط</p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <label className="block text-xs font-extrabold text-slate-700">بداية الدوام
                              <input type="time" value={editStart} onChange={event => setEditStart(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold"/>
                            </label>
                            <label className="block text-xs font-extrabold text-slate-700">نهاية الدوام
                              <input type="time" min={editStart} value={editEnd} onChange={event => setEditEnd(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold"/>
                            </label>
                            <label className="block text-xs font-extrabold text-slate-700">مدة الموعد
                              <select value={editDuration} onChange={event => setEditDuration(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold">
                                <option value="30">30 دقيقة</option>
                                <option value="45">45 دقيقة</option>
                                <option value="60">60 دقيقة</option>
                              </select>
                            </label>
                          </div>
                          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-bold text-slate-700">
                            <input type="checkbox" checked={editActive} onChange={event => setEditActive(event.target.checked)} className="h-4 w-4 accent-teal-700"/>
                            استقبال حجوزات جديدة في هذا اليوم
                          </label>
                          <p className="text-xs leading-5 text-slate-500">إيقاف هذا الخيار يخفي اليوم من المواعيد المتاحة للمرضى، ولا يحذف الحجوزات السابقة.</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => void saveScheduleEdit(item)} disabled={scheduleBusyId === item.id} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-teal-800 disabled:opacity-50">
                              <Save size={16}/>{scheduleBusyId === item.id ? "جارٍ الحفظ..." : "حفظ التعديلات"}
                            </button>
                            <button type="button" onClick={() => setEditingScheduleId(null)} disabled={scheduleBusyId === item.id} className="min-h-11 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-extrabold text-slate-600 hover:bg-slate-50">إلغاء</button>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <SupportCenter role="dentist" initialTicketId={new URLSearchParams(location.search).get("ticket_id")} />
      <ConfirmationDialog open={!!deleteAppointmentTarget} title="حذف الحجز نهائياً" message="سيتم حذف سجل الحجز ورسائل المحادثة والبلاغات المرتبطة به. لا يمكن التراجع عن ذلك. هل تريد المتابعة؟" confirmLabel="نعم، حذف نهائياً" tone="danger" busy={!!appointmentBusy} onConfirm={() => { if (deleteAppointmentTarget) void deleteAppointment(deleteAppointmentTarget); }} onCancel={() => setDeleteAppointmentTarget(null)} />
      <ConfirmationDialog open={!!confirmation} title={confirmation?.title || ""} message={confirmation?.message || ""} confirmLabel={confirmation?.confirmLabel} tone={confirmation?.tone} busy={loggingOut || !!appointmentBusy || !!scheduleBusyId} onConfirm={() => confirmation?.action()} onCancel={() => setConfirmation(null)} />

      <footer className="text-center text-slate-400 text-sm py-8">
        Dental World © {new Date().getFullYear()} – عالم طب الأسنان
      </footer>
    </main>
  );
                                        }
    
