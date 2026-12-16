import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  Activity, Building2, CalendarDays, CheckCircle2, ChevronRight, Clock3, CreditCard,
  Search, ShieldCheck, Stethoscope, Users, RefreshCw, Trash2,
  LayoutDashboard, Bell, Eye, UserRound, MapPin, MessageSquare, Flag
} from "lucide-react";
import ConfirmationDialog from "../components/ConfirmationDialog";
import AdminCatalogManager from "../components/AdminCatalogManager";
import AdminSubscriptions from "../components/AdminSubscriptions";
import ProfileSettingsMenu from "../components/ProfileSettingsMenu";
import AdminSupportTickets from "../components/AdminSupportTickets";
import AdminChatReports from "../components/AdminChatReports";

type Profile = { id: string; full_name: string | null; phone: string | null; avatar_url?: string | null; role: string; created_at: string | null; is_suspended?: boolean; suspended_reason?: string | null };
type Clinic = { id: string; name: string; city: string; address: string | null; phone: string | null; image_url: string | null; owner_user_id: string | null; is_active: boolean | null; is_registration_draft: boolean; created_at: string | null };
type Dentist = { id: string; user_id: string | null; clinic_id: string | null; full_name: string; specialty: string | null; image_url: string | null; is_approved: boolean | null; is_active: boolean | null };
type Appointment = { id: string; patient_id: string; dentist_id: string; clinic_id: string; appointment_date: string; appointment_time: string; status: string | null; notes: string | null };
type Application = { id: string; user_id: string; clinic_name: string; city: string; address: string; contact_phone: string; description: string | null; status: string; created_at: string };
type PaymentStatus = { id: string; application_id: string | null; clinic_id: string; status: string; amount_lyd: number; payment_method: string; payment_reference: string | null; receipt_path: string; created_at: string; plan_id: string };
type SubscriptionPlan = { id: string; name: string; duration_days: number; price_lyd: number };
type DentistApplication = { id: string; user_id: string; full_name: string; specialty: string | null; clinic_id: string | null; clinic_name: string; clinic_city: string; bio: string | null; contact_email: string | null; contact_phone: string | null; status: string; created_at: string };
type Tab = "overview" | "applications" | "clinics" | "dentists" | "appointments" | "users" | "subscriptions" | "support" | "chat_reports";
type Notification = { id: string; title: string; message: string; type: string; appointment_id: string | null; metadata?: Record<string, unknown> | null; is_read: boolean; created_at: string };

const statusLabel: Record<string, string> = {
  pending: "بانتظار التأكيد", confirmed: "مؤكد", rejected: "مرفوض",
  rescheduled: "موعد بديل", cancelled: "ملغي", completed: "مكتمل"
};

export default function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>("overview");
  const [adminName, setAdminName] = useState("مدير المنصة");
  const [adminAvatar, setAdminAvatar] = useState<string | null>(null);
  const [adminUserId, setAdminUserId] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [dentistApplications, setDentistApplications] = useState<DentistApplication[]>([]);
  const [paymentStatuses, setPaymentStatuses] = useState<PaymentStatus[]>([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [receiptUrls, setReceiptUrls] = useState<Record<string, string>>({});
  const [selectedClinicByApplication, setSelectedClinicByApplication] = useState<Record<string, string>>({});
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedAppointmentIds, setSelectedAppointmentIds] = useState<string[]>([]);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirm, setConfirm] = useState<{title:string;message:string;label:string;tone?:"danger"|"success";action:()=>Promise<void>}|null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const section = params.get("section");
    const validSections: Tab[] = ["overview", "applications", "clinics", "dentists", "appointments", "users", "subscriptions", "support", "chat_reports"];
    if (section && validSections.includes(section as Tab)) setTab(section as Tab);
    const targetId = params.get("ticket_id") || params.get("appointment_id") || params.get("application_id");
    if (targetId) setSearch(targetId);
  }, [location.search]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { navigate("/login", { replace: true }); return; }
    const [p,c,d,a,appRows,dentistAppRows,paymentRows] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,avatar_url,role,created_at,is_suspended,suspended_reason").order("created_at",{ascending:false}).limit(300),
      supabase.from("clinics").select("id,name,city,address,phone,image_url,owner_user_id,is_active,is_registration_draft,created_at").order("created_at",{ascending:false}),
      supabase.from("dentists").select("id,user_id,clinic_id,full_name,specialty,image_url,is_approved,is_active").order("full_name"),
      supabase.from("appointments").select("id,patient_id,dentist_id,clinic_id,appointment_date,appointment_time,status,notes").order("appointment_date",{ascending:false}).limit(300),
      supabase.from("clinic_applications").select("id,user_id,clinic_name,city,address,contact_phone,description,status,created_at").order("created_at",{ascending:false}),
      supabase.from("dentist_applications").select("id,user_id,full_name,specialty,clinic_id,clinic_name,clinic_city,bio,contact_email,contact_phone,status,created_at").order("created_at",{ascending:false}),
      supabase.from("subscription_payment_requests").select("id,application_id,clinic_id,status,amount_lyd,payment_method,payment_reference,receipt_path,created_at,plan_id").not("application_id","is",null).order("created_at",{ascending:false})
    ]);
    const failed = p.error || c.error || d.error || a.error || appRows.error || dentistAppRows.error || paymentRows.error;
    if (failed) setError("تعذر تحميل بعض بيانات الإدارة: " + failed.message);
    setProfiles((p.data || []) as Profile[]);
    setClinics((c.data || []) as Clinic[]);
    setDentists((d.data || []) as Dentist[]);
    setAppointments((a.data || []) as Appointment[]);
    setApplications((appRows.data || []) as Application[]);
    setDentistApplications((dentistAppRows.data || []) as DentistApplication[]);
    setPaymentStatuses((paymentRows.data || []) as PaymentStatus[]);
    const { data: planRows, error: planError } = await supabase.from("subscription_plans").select("id,name,duration_days,price_lyd");
    if (planError) setError("تعذر تحميل تفاصيل باقات الاشتراك: " + planError.message);
    setSubscriptionPlans((planRows || []) as SubscriptionPlan[]);
    const receiptPaths = [...new Set((paymentRows.data || []).map((row: PaymentStatus) => row.receipt_path).filter(Boolean))];
    const signedReceipts = await Promise.all(receiptPaths.map(async (path: string) => {
      const { data, error: signedError } = await supabase.storage.from("subscription-receipts").createSignedUrl(path, 3600);
      return !signedError && data?.signedUrl ? [path, data.signedUrl] as const : null;
    }));
    setReceiptUrls(Object.fromEntries(signedReceipts.filter((entry): entry is readonly [string, string] => !!entry)));
    const me = (p.data || []).find((x: Profile) => x.id === auth.user!.id);
    if (me?.role !== "admin") { navigate("/", { replace: true }); return; }
    setAdminName(me.full_name || "مدير المنصة");
    setAdminAvatar(me.avatar_url || null);
    setAdminUserId(auth.user.id);
    const { data: noticeRows, error: noticeError } = await supabase.from("notifications").select("id,title,message,type,appointment_id,metadata,is_read,created_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(30);
    if (noticeError) setError("تعذر تحميل إشعارات المدير: " + noticeError.message);
    setNotifications((noticeRows || []) as Notification[]);
    setLoading(false);
  }, [navigate]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      const id = data.user?.id;
      if (!id || !active) return;
      channel = supabase.channel("admin-notifications-" + id)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + id }, () => { void load(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => { void load(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "dentist_applications" }, () => { void load(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "subscription_payment_requests" }, () => { void load(); })
        .subscribe();
    });
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [load]);

  const filteredClinics = useMemo(() => clinics.filter(x => !x.is_registration_draft && (x.name+" "+x.city).toLowerCase().includes(search.toLowerCase())), [clinics,search]);
  const filteredDentists = useMemo(() => dentists.filter(x => (x.full_name+" "+(x.specialty||"")).toLowerCase().includes(search.toLowerCase())), [dentists,search]);
  const filteredAppointments = useMemo(() => appointments.filter(x => (x.status||"pending").toLowerCase().includes(search.toLowerCase()) || x.appointment_date.includes(search) || x.id.toLowerCase().includes(search.toLowerCase())), [appointments,search]);
  const filteredProfiles = useMemo(() => profiles.filter(x => ((x.full_name||"")+" "+(x.phone||"")+" "+x.role).toLowerCase().includes(search.toLowerCase())), [profiles,search]);
  const pending = appointments.filter(x => (x.status || "pending") === "pending").length;
  const unreadCount = notifications.filter(item => !item.is_read).length;
  const unreadSupportCount = notifications.filter(item => !item.is_read && item.type.startsWith("support_ticket")).length;
  async function markNotificationRead(item: Notification) {
    if (item.is_read) return;
    const auth = await supabase.auth.getUser();
    const { error: e } = await supabase.from("notifications").update({ is_read: true }).eq("id", item.id).eq("user_id", auth.data.user?.id);
    if (e) setError("تعذر تحديث الإشعار: " + e.message);
    else setNotifications(current => current.map(n => n.id === item.id ? { ...n, is_read: true } : n));
  }
  async function openNotification(item: Notification) {
    await markNotificationRead(item);
    const isSupportNotification = item.type.startsWith("support_ticket");
    if (isSupportNotification) {
      const { data: auth } = await supabase.auth.getUser();
      const { error: deleteError } = await supabase.from("notifications").delete()
        .eq("id", item.id).eq("user_id", auth.user?.id);
      if (deleteError) setError("تعذر إخفاء إشعار الدعم: " + deleteError.message);
      else setNotifications(current => current.filter(n => n.id !== item.id));
    }
    setShowNotifications(false);
    const params = new URLSearchParams();
    if (item.type.startsWith("subscription_")) params.set("section", "subscriptions");
    else if (item.type.startsWith("support_ticket")) {
      params.set("section", "support");
      const ticketId = String(item.metadata?.ticket_id || "");
      if (ticketId) params.set("ticket_id", ticketId);
    } else if (item.type === "chat_report") {\n      params.set("section", "chat_reports");\n      const reportId = String(item.metadata?.chat_report_id || "");\n      if (reportId) params.set("report_id", reportId);\n    } else if (item.type === "dentist_application_new") params.set("section", "applications");
    else {
      params.set("section", "appointments");
      if (item.appointment_id) params.set("appointment_id", item.appointment_id);
    }
    navigate("/admin?" + params.toString());
  }
  async function deleteAdminNotifications(ids: string[] | null) {
    if (notificationBusy) return; setNotificationBusy(true);
    const auth = await supabase.auth.getUser(); const userId = auth.data.user?.id;
    if (!userId) { setError("انتهت جلسة المدير."); setNotificationBusy(false); return; }
    let query = supabase.from("notifications").delete().eq("user_id", userId);
    if (ids) query = query.in("id", ids);
    const { data: removed, error: e } = await query.select("id");
    if (e) setError("تعذر حذف الإشعارات: " + e.message);
    else { const removedIds = new Set((removed || []).map(x => x.id)); setNotifications(current => current.filter(n => !removedIds.has(n.id))); setSelectedNotifications([]); if (!removedIds.size) setError("لم يتم حذف أي إشعار."); }
    setNotificationBusy(false);
  }

  async function toggleUserSuspension(item: Profile) {
    if (item.role === "admin" || item.id === adminUserId) return;
    let reason: string | null = null;
    if (!item.is_suspended) {
      reason = window.prompt("اكتب سبب حظر هذا الحساب:");
      if (!reason || reason.trim().length < 3) return;
    } else if (!window.confirm("هل تريد فك الحظر عن هذا الحساب؟")) return;
    setBusyId(item.id); setError(""); setSuccess("");
    const { data, error: rpcError } = await supabase.rpc("admin_set_user_suspension", {
      p_user_id: item.id, p_suspended: !item.is_suspended, p_reason: reason
    });
    if (rpcError || !(data as {success?:boolean}|null)?.success) setError("تعذر تنفيذ الحظر: " + (rpcError?.message || "لم يؤكد النظام العملية."));
    else { setSuccess(item.is_suspended ? "تم فك حظر الحساب." : "تم حظر الحساب على مستوى المنصة."); await load(); }
    setBusyId("");
  }

  async function toggleClinic(item: Clinic) {
    setBusyId(item.id); setError(""); setSuccess("");
    const { error: e } = await supabase.from("clinics").update({is_active: !item.is_active}).eq("id",item.id);
    if (e) setError(e.message); else { setSuccess(item.is_active ? "تم إيقاف ظهور العيادة." : "تم تفعيل العيادة وظهورها للمرضى."); await load(); }
    setBusyId("");
  }
  async function assignClinicOwner(item: Clinic, ownerId: string) {
    setBusyId(item.id); setError(""); setSuccess("");
    const { error: e } = await supabase.from("clinics").update({ owner_user_id: ownerId || null }).eq("id", item.id);
    if (e) setError("تعذر ربط مالك العيادة: " + e.message);
    else { setSuccess("تم تحديث مالك العيادة. يمكنه الآن الدخول إلى بوابة الاشتراكات."); await load(); }
    setBusyId("");
  }
  async function toggleDentist(item: Dentist) {
    setBusyId(item.id); setError(""); setSuccess("");
    const { error: e } = await supabase.from("dentists").update({is_active: !item.is_active}).eq("id",item.id);
    if (e) setError(e.message); else { setSuccess(item.is_active ? "تم إيقاف الطبيب وإخفاؤه من الدليل." : "تم تفعيل الطبيب وإظهاره إذا كانت عيادته نشطة."); await load(); }
    setBusyId("");
  }
  async function bulkDeleteRecords(userIds: string[], appointmentIds: string[]) {
    if (busyId) return;
    setBusyId("bulk-delete"); setError(""); setSuccess("");
    const { data, error: deleteError } = await supabase.rpc("admin_bulk_delete_records", {
      p_user_ids: userIds,
      p_appointment_ids: appointmentIds
    });
    if (deleteError || !(data as {success?:boolean}|null)?.success) {
      setError("تعذر الحذف الآمن: " + (deleteError?.message || "لم يؤكد النظام العملية."));
    } else {
      const result = data as {deleted_accounts?:number;deleted_appointments?:number};
      setSuccess("اكتمل الحذف: " + (result.deleted_accounts||0) + " حساب، و" + (result.deleted_appointments||0) + " حجز. تم الاحتفاظ بحساب المدير وإعدادات المنصة.");
      setSelectedAccountIds([]); setSelectedAppointmentIds([]);
      await load();
    }
    setBusyId("");
  }
  function requestBulkDelete(userIds: string[], appointmentIds: string[], title: string) {
    if (!userIds.length && !appointmentIds.length) { setError("حدد عنصراً واحداً على الأقل للحذف."); return; }
    setConfirm({
      title,
      message: "هذا الحذف نهائي. سيتم حذف الحسابات المحددة وبياناتها المرتبطة والحجوزات التابعة لها، أو الحجوزات المحددة فقط. لن يتم حذف حساب المدير أو باقات المنصة.",
      label: "نعم، حذف نهائياً",
      tone: "danger",
      action: async () => { setConfirm(null); await bulkDeleteRecords(userIds, appointmentIds); }
    });
  }
  async function changeAppointment(item: Appointment, status: string) {
    setBusyId(item.id); setError(""); setSuccess("");
    const { error: e } = await supabase.from("appointments").update({status}).eq("id",item.id);
    if (e) setError(e.message); else { setSuccess("تم تحديث حالة الحجز."); await load(); }
    setBusyId("");
  }
  async function reviewApplication(item: Application, approve: boolean) {
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const { data, error: reviewError } = await supabase.rpc("admin_review_clinic_application", {
        p_application_id: item.id,
        p_approve: approve
      });
      if (reviewError) {
        setError(reviewError.message.includes("clinic_application_already_reviewed")
          ? "تمت مراجعة هذا الطلب مسبقاً. حدّث القائمة للتحقق من حالته."
          : "تعذر اعتماد طلب العيادة: " + reviewError.message);
        return;
      }
      const result = data as { success?: boolean; status?: string; clinic_id?: string | null } | null;
      if (!result?.success || result.status !== (approve ? "approved" : "rejected")) {
        setError("لم يؤكد النظام حفظ قرار مراجعة الطلب. حدّث القائمة وتحقق من الحالة قبل إعادة المحاولة.");
        return;
      }
      const { data: verifiedApplication, error: verifyError } = await supabase
        .from("clinic_applications").select("status").eq("id", item.id).maybeSingle();
      if (verifyError || verifiedApplication?.status !== result.status) {
        setError("لم نتمكن من التحقق من تثبيت قرار المراجعة. راجع الطلب قبل إعادة المحاولة.");
        return;
      }
      if (approve) {
        if (!result.clinic_id) {
          setError("تم تحديث الطلب لكن لم يُرجع النظام معرّف العيادة. راجع قاعدة البيانات قبل المتابعة.");
          return;
        }
        const { data: clinic, error: clinicVerifyError } = await supabase
          .from("clinics").select("id,is_active,is_registration_draft,owner_user_id")
          .eq("id", result.clinic_id).maybeSingle();
        if (clinicVerifyError || !clinic?.is_active || clinic.is_registration_draft || clinic.owner_user_id !== item.user_id) {
          setError("تمت مراجعة الطلب لكن تعذر التحقق من تفعيل العيادة وربط مالكها. راجع بيانات العيادة.");
          return;
        }
      }
      setSuccess(approve ? "تم اعتماد طلب العيادة ونشرها والتحقق من ربط مالكها." : "تم رفض طلب تسجيل العيادة وتثبيت القرار.");
    } finally {
      await load();
      setBusyId("");
    }
  }
  async function cleanupRejectedHistory() {
    if (busyId) return;
    setBusyId("cleanup-rejected-history"); setError(""); setSuccess("");
    const { data: rejectedRows, error: queryError } = await supabase.from("dentist_applications").select("id").eq("status", "rejected");
    if (queryError) {
      setError("تعذر قراءة طلبات الرفض السابقة: " + queryError.message);
      setBusyId("");
      return;
    }
    let cleaned = 0;
    let failed = 0;
    for (const row of rejectedRows || []) {
      const { data, error: cleanupError } = await supabase.functions.invoke("review-dentist-application", {
        body: { application_id: row.id, cleanup_history: true }
      });
      if (cleanupError || !data?.success) failed++;
      else cleaned++;
    }
    if (failed) setError(`تم تنظيف ${cleaned} طلباً، وتعذر تنظيف ${failed}. أعد المحاولة بعد مراجعة سبب الخطأ.`);
    else setSuccess(cleaned ? `تم حذف بيانات ${cleaned} طلبات رفض سابقة وإيصالاتها وصورها، مع الإبقاء على حسابات الدخول وكلمات المرور. الحساب الذي لديه طبيب معتمد لم تُمس بياناته الحالية.` : "لا توجد طلبات رفض سابقة تحتاج إلى تنظيف.");
    await load();
    setBusyId("");
  }

  async function reviewDentistApplication(item: DentistApplication, approve: boolean) {
    setBusyId(item.id); setError(""); setSuccess("");
    const { data: reviewResult, error: reviewError } = await supabase.functions.invoke("review-dentist-application", {
      body: { application_id: item.id, approve }
    });
    if (reviewError || !reviewResult?.success) {
      setError("تعذر مراجعة طلب الطبيب: " + (reviewResult?.message || reviewError?.message || "حدث خطأ غير متوقع."));
    } else if (approve) {
      const applicationCheck = await supabase.from("dentist_applications").select("status,clinic_id").eq("id", item.id).maybeSingle();
      const [dentistCheck, clinicCheck] = await Promise.all([
        supabase.from("dentists").select("id,is_approved,is_active,clinic_id").eq("user_id", item.user_id).maybeSingle(),
        supabase.from("clinics").select("id,is_active,is_registration_draft,owner_user_id").eq("id", applicationCheck.data?.clinic_id || item.clinic_id || "00000000-0000-0000-0000-000000000000").maybeSingle()
      ]);
      if (applicationCheck.error || applicationCheck.data?.status !== "approved" ||
          !dentistCheck.data?.is_approved || !dentistCheck.data?.is_active ||
          dentistCheck.data?.clinic_id !== applicationCheck.data?.clinic_id ||
          clinicCheck.error || !clinicCheck.data || clinicCheck.data.is_registration_draft ||
          clinicCheck.data.owner_user_id !== item.user_id) {
        setError("تم تنفيذ المراجعة لكن تعذر التحقق من اكتمال اعتماد الطبيب وربطه بالعيادة. راجع البيانات قبل المتابعة.");
      } else {
        setSuccess("تم اعتماد الطبيب والتحقق من حفظ ملفه وربطه بالعيادة.");
      }
    } else {
      const [applicationCheck, paymentsCheck, profileCheck] = await Promise.all([
        supabase.from("dentist_applications").select("id").eq("user_id", item.user_id),
        supabase.from("subscription_payment_requests").select("id").eq("submitted_by", item.user_id),
        supabase.from("profiles").select("role,full_name,phone,avatar_url").eq("id", item.user_id).maybeSingle()
      ]);
      if (applicationCheck.error || paymentsCheck.error || profileCheck.error ||
          (applicationCheck.data || []).length > 0 || (paymentsCheck.data || []).length > 0 ||
          profileCheck.data?.role !== "dentist" || profileCheck.data.full_name || profileCheck.data.phone || profileCheck.data.avatar_url) {
        setError("لم يكتمل تنظيف بيانات طلب الرفض كما ينبغي. أوقفنا رسالة النجاح حتى تتم مراجعة الحساب.");
      } else {
        setSuccess("تم رفض الطلب وحذف بيانات الطبيب والعيادة والإيصالات والصور. احتفظ النظام بحساب الدخول فقط.");
      }
    }
    await load(); setBusyId("");
  }
  async function acceptDentistApplication(item: DentistApplication, payment: PaymentStatus | undefined, targetClinicId: string | null = null) {
    if (!payment || !["pending", "approved"].includes(payment.status)) {
      setError("لا يمكن قبول الطبيب قبل استلام إثبات دفع صالح.");
      return;
    }
    if (payment.status === "pending") {
      setBusyId(item.id); setError(""); setSuccess("");
      const { data, error: paymentError } = await supabase.rpc("admin_review_subscription_payment", {
        p_request_id: payment.id, p_approve: true, p_admin_note: null, p_target_clinic_id: targetClinicId
      });
      if (paymentError || !(data as { success?: boolean })?.success) {
        setError(paymentError?.message.includes("target_clinic_unavailable") ? "العيادة المختارة لم تعد متاحة. حدّث القائمة واختر عيادة نشطة أخرى." : "تعذر تأكيد الدفع. تحقق من الإيصال وحالة الطلب ثم أعد المحاولة.");
        await load(); setBusyId(""); return;
      }
      const { data: verifiedPayment, error: verifyError } = await supabase.from("subscription_payment_requests").select("status,clinic_id").eq("id", payment.id).maybeSingle();
      if (verifyError || verifiedPayment?.status !== "approved" || (targetClinicId && verifiedPayment?.clinic_id !== targetClinicId)) {
        setError("لم يتم التحقق من تثبيت الدفع وربط العيادة. لم نكمل قبول الطبيب؛ حدّث الصفحة وراجع الطلب.");
        await load(); setBusyId(""); return;
      }
      setBusyId("");
    }
    await reviewDentistApplication(item, true);
  }

  const tabs: {id:Tab;label:string;icon:typeof LayoutDashboard}[] = [
    {id:"overview",label:"نظرة عامة",icon:LayoutDashboard},
    {id:"applications",label:"طلبات التسجيل",icon:Building2},
    {id:"clinics",label:"العيادات",icon:Building2},
    {id:"dentists",label:"الأطباء",icon:Stethoscope},
    {id:"appointments",label:"الحجوزات",icon:CalendarDays},
    {id:"users",label:"المستخدمون",icon:Users},
    {id:"subscriptions",label:"الاشتراكات",icon:CreditCard},
    {id:"support",label:"بلاغات الدعم",icon:MessageSquare},
    {id:"chat_reports",label:"بلاغات الدردشة",icon:Flag}
  ];

  return <main dir="rtl" className="min-h-screen bg-[#f3f7f8] text-slate-800 admin-dashboard">
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-700 text-white"><ShieldCheck size={24}/></span><span><b className="block text-lg font-black text-slate-900">Dental World</b><small className="text-xs text-slate-500">مركز إدارة المنصة</small></span></Link>
        <div className="flex items-center gap-2"><div className="relative"><button onClick={()=>setShowNotifications(v=>!v)} aria-label="الإشعارات" className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-teal-50"><Bell size={19}/>{unreadCount>0&&<span className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">{unreadCount>99?"99+":unreadCount}</span>}</button>{showNotifications&&<div className="fixed left-1/2 top-16 z-[100] w-[min(22rem,calc(100vw-1rem))] -translate-x-1/2 overflow-hidden rounded-2xl border bg-white shadow-2xl"><div className="flex items-center justify-between border-b p-3"><b className="text-sm">إشعارات المدير</b><button onClick={()=>setShowNotifications(false)} aria-label="إغلاق" className="rounded-lg px-2 py-1 text-slate-500">×</button></div>{notifications.length>0&&<div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-2 text-[11px]"><label className="flex items-center gap-2"><input type="checkbox" checked={selectedNotifications.length===notifications.length} onChange={e=>setSelectedNotifications(e.target.checked?notifications.map(n=>n.id):[])}/> تحديد الكل</label><button disabled={notificationBusy||!selectedNotifications.length} onClick={()=>void deleteAdminNotifications(selectedNotifications)} className="font-bold text-rose-600 disabled:opacity-40">حذف المحدد</button><button disabled={notificationBusy} onClick={()=>void deleteAdminNotifications(null)} className="font-bold text-rose-700 disabled:opacity-40">حذف الكل</button></div>}<div className="max-h-[min(65vh,24rem)] overflow-y-auto">{notifications.length===0?<p className="p-6 text-center text-sm text-slate-500">لا توجد إشعارات.</p>:notifications.map(n=><div key={n.id} className={"flex items-start gap-2 border-b p-3 transition "+(!n.is_read?"bg-rose-50/80":"bg-white")}><input type="checkbox" checked={selectedNotifications.includes(n.id)} onChange={e=>setSelectedNotifications(cur=>e.target.checked?[...cur,n.id]:cur.filter(id=>id!==n.id))}/><button onClick={()=>void openNotification(n)} className="min-w-0 flex-1 text-right"><span className="flex items-center justify-between gap-2"><b className={"block text-sm "+(!n.is_read?"text-rose-800":"text-slate-800")}>{n.title}</b>{!n.is_read&&<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[9px] font-black text-white"><i className="h-1.5 w-1.5 rounded-full bg-white"/>جديد</span>}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{n.message}</span><small className="text-[10px] text-slate-400">{new Date(n.created_at).toLocaleString("ar-LY")}</small></button><button onClick={()=>void deleteAdminNotifications([n.id])} className="text-xs font-bold text-rose-600">حذف</button></div>)}</div></div>}</div><button onClick={()=>void load()} className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-2 sm:px-3 text-sm font-bold text-slate-600 hover:bg-slate-50"><RefreshCw size={16}/><span className="hidden sm:inline">تحديث</span></button><ProfileSettingsMenu role="admin" userId={adminUserId} fullName={adminName} avatarUrl={adminAvatar} onCleanup={() => setConfirm({title:"تنظيف سجلات الرفض السابقة",message:"سيتم حذف بيانات طلبات الأطباء المرفوضة السابقة وإيصالاتها وصورها، مع الحفاظ على حسابات الدخول وكلمات المرور وبيانات الأطباء المعتمدين. هل تريد المتابعة؟",label:"تأكيد التنظيف",action:cleanupRejectedHistory})}/></div>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:py-9">
      <aside className="h-fit rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-5 rounded-2xl bg-gradient-to-br from-[#073b3b] to-[#0e9189] p-5 text-white"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><ShieldCheck size={23}/></span><p className="mt-4 text-xs text-teal-100">مرحباً بك</p><h2 className="mt-1 text-lg font-black">{adminName}</h2><p className="mt-1 text-xs text-teal-100">مدير النظام · صلاحيات كاملة</p></div>
        <nav className="grid grid-cols-2 gap-2 lg:grid-cols-1">{tabs.map(t=>{const I=t.icon;return <button key={t.id} onClick={()=>{setTab(t.id);setSearch("");}} className={"flex items-center gap-3 rounded-xl px-3 py-3 text-right text-sm font-extrabold transition "+(tab===t.id?"bg-teal-50 text-teal-800 ring-1 ring-teal-100":"text-slate-500 hover:bg-slate-50")}><I size={18}/>{t.label}{t.id==="appointments"&&pending>0&&<span className="mr-auto rounded-full bg-rose-600 px-2 py-0.5 text-[10px] text-white">{pending}</span>}{t.id==="applications"&&dentistApplications.filter(x=>x.status==="pending").length>0&&<span className="mr-auto rounded-full bg-rose-600 px-2 py-0.5 text-[10px] text-white">{dentistApplications.filter(x=>x.status==="pending").length}</span>}{t.id==="support"&&unreadSupportCount>0&&<span className="mr-auto inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">{unreadSupportCount>99?"99+":unreadSupportCount}</span>}</button>})}</nav>
        <Link to="/" className="mt-5 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-sm font-bold text-slate-500 hover:text-teal-700"><ChevronRight size={16}/> العودة للموقع</Link>
      </aside>
      <section className="min-w-0">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black tracking-wider text-teal-700">ADMINISTRATION CENTER</p><h1 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">{tabs.find(x=>x.id===tab)?.label}</h1><p className="mt-2 text-sm text-slate-500">إدارة ومتابعة خدمات عالم طب الأسنان من مكان واحد.</p></div>{tab!=="overview"&&<div className="relative w-full sm:w-72"><Search className="absolute right-3 top-3 text-slate-400" size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="بحث..." className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3 text-sm outline-none focus:border-teal-500"/></div>}</div>
        {error&&<div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</div>}
        {success&&<div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{success}</div>}
        {loading?<div className="rounded-3xl border bg-white py-20 text-center text-slate-500"><Activity className="mx-auto mb-3 animate-pulse text-teal-600"/>جارٍ تحميل لوحة الإدارة...</div>:<>
          {tab==="overview"&&<><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[{label:"العيادات",value:clinics.filter(c=>!c.is_registration_draft).length,icon:Building2,color:"bg-cyan-50 text-cyan-700"},{label:"الأطباء",value:dentists.length,icon:Stethoscope,color:"bg-teal-50 text-teal-700"},{label:"المستخدمون",value:profiles.length,icon:Users,color:"bg-violet-50 text-violet-700"},{label:"حجوزات معلقة",value:pending,icon:Clock3,color:"bg-amber-50 text-amber-700"}].map(k=>{const I=k.icon;return <article key={k.label} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"><span className={"inline-flex rounded-xl p-3 "+k.color}><I size={21}/></span><p className="mt-4 text-sm font-bold text-slate-500">{k.label}</p><strong className="mt-1 block text-3xl font-black text-slate-900">{k.value}</strong></article>})}
          </div><div className="mt-6 grid gap-5 xl:grid-cols-2"><section className="rounded-3xl border bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-black">آخر الحجوزات</h2><button onClick={()=>setTab("appointments")} className="text-xs font-extrabold text-teal-700">عرض الكل</button></div>{appointments.slice(0,5).map(a=><div key={a.id} className="flex items-center justify-between gap-3 border-b py-4 last:border-0"><span className="min-w-0"><b className="block text-sm">{a.appointment_date}</b><small className="text-slate-500">{a.appointment_time.slice(0,5)} · {statusLabel[a.status||"pending"]||a.status}</small></span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{a.id.slice(0,8)}</span></div>)}{appointments.length===0&&<p className="py-8 text-center text-sm text-slate-400">لا توجد حجوزات حتى الآن.</p>}</section><section className="rounded-3xl border bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-black">حالة العيادات</h2><button onClick={()=>setTab("clinics")} className="text-xs font-extrabold text-teal-700">إدارة العيادات</button></div>{clinics.filter(c=>!c.is_registration_draft).slice(0,5).map(c=><div key={c.id} className="flex items-center justify-between gap-3 border-b py-4 last:border-0"><span className="min-w-0"><b className="block truncate text-sm">{c.name}</b><small className="text-slate-500">{c.city}</small></span><span className={"rounded-full px-3 py-1 text-xs font-bold "+(c.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{c.is_active?"نشطة":"متوقفة"}</span></div>)}</section></div></>}
          {tab==="applications"&&<div className="space-y-5"><section className="space-y-3"><h3 className="text-lg font-black">طلبات تسجيل العيادات</h3>{applications.filter(x=>x.status==="pending").filter(x=>(x.clinic_name+" "+x.city).toLowerCase().includes(search.toLowerCase())).map(item=><article key={item.id} className="rounded-2xl border bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{item.clinic_name}</h3><p className="mt-1 text-sm text-slate-500">{item.city} · {item.address}</p><p className="mt-2 text-sm text-slate-600">رقم الإدارة: <span dir="ltr">{item.contact_phone}</span></p>{item.description&&<p className="mt-2 text-sm leading-6 text-slate-500">{item.description}</p>}</div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">بانتظار المراجعة</span></div><div className="mt-4 flex gap-2"><button disabled={busyId===item.id} onClick={()=>setConfirm({title:"اعتماد العيادة",message:"سيتم إنشاء صفحة العيادة وإظهارها للمرضى. هل راجعت بياناتها وتريد اعتمادها؟",label:"اعتماد ونشر",action:async()=>{setConfirm(null);await reviewApplication(item,true);}})} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white">اعتماد ونشر</button><button disabled={busyId===item.id} onClick={()=>setConfirm({title:"رفض الطلب",message:"هل تريد رفض طلب تسجيل هذه العيادة؟",label:"تأكيد الرفض",action:async()=>{setConfirm(null);await reviewApplication(item,false);}})} className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700">رفض</button></div></article>)}{applications.filter(x=>x.status==="pending").length===0&&<p className="rounded-2xl bg-white p-10 text-center text-slate-400">لا توجد طلبات عيادات معلقة.</p>}</section><section className="space-y-3"><h3 className="text-lg font-black">طلبات انضمام الأطباء</h3>{dentistApplications.filter(x=>x.status==="pending").filter(x=>(x.full_name+" "+(x.specialty||"")+" "+x.clinic_name+" "+x.clinic_city).toLowerCase().includes(search.toLowerCase())).map(item=><article key={item.id} className="rounded-2xl border bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{item.full_name}</h3><p className="mt-1 text-sm text-slate-500">{item.specialty||"طبيب أسنان"} · {item.clinic_name} — {item.clinic_city}</p>
          {(() => {
            const payment=paymentStatuses.find(x=>x.application_id===item.id);
            const status=payment?.status;
            const plan=payment ? subscriptionPlans.find(x=>x.id===payment.plan_id) : undefined;
            const selectedClinicId=selectedClinicByApplication[item.id] || "";
            const selectedClinic=clinics.find(x=>x.id===selectedClinicId);
            return <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              {status==="pending"&&<div className="mb-3 rounded-xl border border-teal-100 bg-white p-3">
                <label className="block text-xs font-black text-slate-700">العيادة التي سينضم إليها الطبيب
                  <select value={selectedClinicId} disabled={busyId===item.id} onChange={e=>setSelectedClinicByApplication(current=>({...current,[item.id]:e.target.value}))} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold">
                    <option value="">إنشاء عيادة مستقلة جديدة باسم الطبيب</option>
                    {clinics.filter(c=>c.is_active&&!c.is_registration_draft&&c.id!==item.clinic_id).map(c=><option key={c.id} value={c.id}>{c.name} — {c.city}</option>)}
                  </select>
                </label>
                <p className="mt-2 text-[11px] leading-5 text-slate-500">يمكنك ربط الطبيب بعيادة موجودة بدلاً من إنشاء صفحة مكررة. سيتم تثبيت هذا الربط عند قبول الطبيب.</p>
              </div>}
              <p className={`text-xs font-black ${status==="approved"?"text-emerald-700":status==="rejected"?"text-rose-700":"text-amber-700"}`}>{status==="approved"?"✓ تم اعتماد الدفع وتفعيل الاشتراك":status==="pending"?"إيصال الدفع بانتظار المراجعة":status==="rejected"?"إيصال الدفع مرفوض — يلزم إيصال جديد":"لم يرسل الطبيب إثبات الدفع بعد"}</p>
              {payment&&<><p className="mt-2 text-xs text-slate-600">الباقة: <b>{plan?.name||"باقة غير معروفة"}</b> · المدة: <b>{plan?.duration_days ? `${plan.duration_days} يوم` : "—"}</b></p><p className="mt-1 text-xs text-slate-600">المبلغ: <b>{Number(payment.amount_lyd).toLocaleString("ar-LY")} د.ل</b> · طريقة الدفع: <b>{payment.payment_method}</b></p>
                {payment.payment_reference&&<p className="mt-1 text-xs text-slate-600">مرجع التحويل: <b>{payment.payment_reference}</b></p>}
                <p className="mt-1 text-[11px] text-slate-400">تاريخ الإرسال: {new Date(payment.created_at).toLocaleString("ar-LY")}</p>
                {receiptUrls[payment.receipt_path]?<a href={receiptUrls[payment.receipt_path]} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-black text-teal-800"><Eye size={14}/>فتح إيصال الدفع</a>:<p className="mt-2 text-xs text-rose-600">تعذر إنشاء رابط الإيصال؛ حدّث الصفحة أو راجع تبويب الاشتراكات.</p>}
                </>}
            </div>;
          })()}
          <p className="mt-2 text-sm text-slate-600">البريد: <span dir="ltr">{item.contact_email||"—"}</span></p><p className="mt-1 text-sm text-slate-600">هاتف الطبيب: <span dir="ltr">{item.contact_phone||"—"}</span></p><p className="mt-1 text-sm text-slate-600">العيادة: <b>{item.clinic_name}</b> · {item.clinic_city}{clinics.find(x=>x.id===item.clinic_id)?.address ? ` · ${clinics.find(x=>x.id===item.clinic_id)?.address}` : ""}</p>{clinics.find(x=>x.id===item.clinic_id)?.phone&&<p className="mt-1 text-sm text-slate-600">هاتف العيادة: <span dir="ltr">{clinics.find(x=>x.id===item.clinic_id)?.phone}</span></p>}{item.bio&&<p className="mt-2 text-sm leading-6 text-slate-500">النبذة المهنية: {item.bio}</p>}
          <p className="mt-2 text-[11px] text-slate-400">تاريخ تقديم الطلب: {new Date(item.created_at).toLocaleString("ar-LY")}</p>
          </div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">بانتظار المراجعة</span></div>
          <div className="mt-4 flex flex-wrap gap-2"><button disabled={busyId===item.id||!paymentStatuses.find(x=>x.application_id===item.id)||!["pending","approved"].includes(paymentStatuses.find(x=>x.application_id===item.id)?.status||"")||!receiptUrls[paymentStatuses.find(x=>x.application_id===item.id)?.receipt_path||""]} onClick={()=>setConfirm({title:"قبول الطبيب",message:paymentStatuses.find(x=>x.application_id===item.id)?.status==="pending"?"سيتم التحقق من الإيصال وتأكيد الدفع وتفعيل الاشتراك، ثم اعتماد الطبيب وربطه بالعيادة المحددة. هل تريد المتابعة؟":"تم تأكيد الدفع مسبقاً. سيتم اعتماد الطبيب وربطه بالعيادة. هل تريد المتابعة؟",label:"قبول الطبيب",action:async()=>{setConfirm(null);await acceptDentistApplication(item,paymentStatuses.find(x=>x.application_id===item.id),selectedClinicByApplication[item.id]||null);}})} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">قبول الطبيب</button><button disabled={busyId===item.id} onClick={()=>setConfirm({title:"رفض طلب الطبيب",message:"هل تريد رفض طلب انضمام هذا الطبيب؟",label:"تأكيد الرفض",action:async()=>{setConfirm(null);await reviewDentistApplication(item,false);}})} className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700">رفض طلب الطبيب</button></div></article>)}{dentistApplications.filter(x=>x.status==="pending").length===0&&<p className="rounded-2xl bg-white p-10 text-center text-slate-400">لا توجد طلبات أطباء معلقة.</p>}</section></div>}
          {(tab==="clinics"||tab==="dentists")&&<AdminCatalogManager clinics={clinics.filter(c=>!c.is_registration_draft)} profiles={profiles} onCreated={load}/>}
          {tab==="subscriptions"&&<AdminSubscriptions/>}
          {tab==="support"&&<AdminSupportTickets/>}\n          {tab==="chat_reports"&&<AdminChatReports/>}
          {tab==="clinics"&&<div className="grid gap-4 xl:grid-cols-2">{filteredClinics.map(c=><article key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3">{c.image_url?<img src={c.image_url} alt={c.name} className="h-14 w-14 rounded-xl object-cover"/>:<span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700"><Building2/></span>}<span className={"rounded-full px-3 py-1 text-xs font-bold "+(c.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{c.is_active?"ظاهرة للمرضى":"غير ظاهرة"}</span></div><h3 className="mt-4 text-lg font-black">{c.name}</h3><p className="mt-1 flex items-center gap-1 text-sm text-slate-500"><MapPin size={14}/>{c.city} · {c.address||"لم يحدد العنوان"}</p>{c.phone&&<p className="mt-2 text-xs text-slate-500">{c.phone}</p>}<label className="mt-3 block text-xs font-bold text-slate-600">مالك العيادة / حساب الاشتراك<select disabled={busyId===c.id} value={c.owner_user_id||""} onChange={e=>void assignClinicOwner(c,e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs"><option value="">بدون مالك مرتبط</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.full_name||p.id} · {p.role}</option>)}</select></label><button disabled={busyId===c.id} onClick={()=>setConfirm({title:c.is_active?"إيقاف العيادة":"تفعيل العيادة",message:c.is_active?"لن تظهر هذه العيادة للمرضى حتى إعادة تفعيلها. هل تريد المتابعة؟":"ستصبح العيادة متاحة للمرضى في الموقع. هل تريد المتابعة؟",label:c.is_active?"نعم، إيقاف":"نعم، تفعيل",action:async()=>{setConfirm(null);await toggleClinic(c);}})} className="mt-5 w-full rounded-xl border border-teal-200 bg-teal-50 py-2.5 text-sm font-extrabold text-teal-800 disabled:opacity-50">{busyId===c.id?"جارٍ التحديث...":c.is_active?"إيقاف ظهور العيادة":"تفعيل العيادة"}</button></article>)}{filteredClinics.length===0&&<p className="col-span-full rounded-2xl bg-white p-10 text-center text-slate-400">لا توجد نتائج.</p>}</div>}
          {tab==="dentists"&&<div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-100 bg-white p-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={filteredDentists.length>0&&filteredDentists.every(d=>!!d.user_id&&selectedAccountIds.includes(d.user_id))} onChange={e=>setSelectedAccountIds(e.target.checked?filteredDentists.map(d=>d.user_id).filter((id):id is string=>!!id):[])} /> تحديد كل الأطباء ({filteredDentists.length})</label>
              <button disabled={busyId!==""||selectedAccountIds.length===0} onClick={()=>requestBulkDelete(selectedAccountIds.filter(id=>dentists.some(d=>d.user_id===id)) ,[],"حذف الأطباء المحددين")} className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-40"><Trash2 size={15}/> حذف المحدد</button>
            </div>
            {filteredDentists.map(d=><article key={d.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4 shadow-sm">
              <span className="flex min-w-0 items-center gap-3">
                <input type="checkbox" checked={!!d.user_id&&selectedAccountIds.includes(d.user_id)} onChange={e=>setSelectedAccountIds(v=>e.target.checked?(d.user_id?[...new Set([...v,d.user_id])]:v):v.filter(id=>id!==d.user_id))} aria-label={"تحديد الطبيب "+d.full_name}/>
                {d.image_url?<img src={d.image_url} alt={d.full_name} className="h-12 w-12 shrink-0 rounded-xl object-cover"/>:<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><Stethoscope/></span>}
                <span className="min-w-0"><b className="block truncate">{d.full_name}</b><small className="text-slate-500">{d.specialty||"طبيب أسنان"} · {clinics.find(c=>c.id===d.clinic_id)?.name||"لا توجد عيادة مرتبطة"}</small></span>
              </span>
              <span className="flex items-center gap-2"><span className={"rounded-full px-3 py-1 text-xs font-bold "+(d.is_active?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-700")}>{d.is_active?"نشط":"موقوف"}{!d.is_approved?" · غير معتمد":""}</span>
                <button disabled={busyId!==""} onClick={()=>requestBulkDelete(d.user_id?[d.user_id]:[],[],"حذف حساب الطبيب")} className="flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-40"><Trash2 size={14}/> حذف</button>
                <button disabled={busyId===d.id} onClick={()=>setConfirm({title:d.is_active?"إيقاف الطبيب":"تفعيل الطبيب",message:d.is_active?"سيختفي هذا الطبيب من دليل الأطباء ولن يستقبل حجوزات جديدة، وستبقى العيادة وبقية أطبائها ظاهرة. هل تريد المتابعة؟":"سيظهر الطبيب مجدداً إذا كان معتمداً وكانت عيادته نشطة. هل تريد المتابعة؟",label:d.is_active?"إيقاف الطبيب":"تفعيل الطبيب",action:async()=>{setConfirm(null);await toggleDentist(d);}})} className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{d.is_active?"إيقاف الطبيب":"تفعيل الطبيب"}</button>
              </span>
            </article>)}
            {filteredDentists.length===0&&<p className="rounded-2xl bg-white p-10 text-center text-slate-400">لا توجد نتائج.</p>}
          </div>}
          {tab==="appointments"&&<div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-100 bg-white p-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={filteredAppointments.length>0&&filteredAppointments.every(a=>selectedAppointmentIds.includes(a.id))} onChange={e=>setSelectedAppointmentIds(e.target.checked?filteredAppointments.map(a=>a.id):[])} /> تحديد كل الحجوزات ({filteredAppointments.length})</label>
              <button disabled={busyId!==""||selectedAppointmentIds.length===0} onClick={()=>requestBulkDelete([],selectedAppointmentIds,"حذف الحجوزات المحددة")} className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-40"><Trash2 size={15}/> حذف المحدد</button>
            </div>
            {filteredAppointments.map(a=><article key={a.id} className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3"><label className="flex items-center gap-2"><input type="checkbox" checked={selectedAppointmentIds.includes(a.id)} onChange={e=>setSelectedAppointmentIds(v=>e.target.checked?[...new Set([...v,a.id])]:v.filter(id=>id!==a.id))}/><span><b className="block text-sm">{a.appointment_date} · {a.appointment_time.slice(0,5)}</b><small className="mt-1 block text-slate-500">رقم الحجز: {a.id.slice(0,8)} · {statusLabel[a.status||"pending"]||a.status}</small></span></label><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{a.status||"pending"}</span></div>
              <div className="mt-4 flex flex-wrap gap-2">{["pending","confirmed","rejected","cancelled","completed"].map(s=><button key={s} disabled={busyId===a.id||(a.status||"pending")===s} onClick={()=>setConfirm({title:"تغيير حالة الحجز",message:"هل تريد تغيير حالة هذا الحجز إلى: "+(statusLabel[s]||s)+"؟",label:"تأكيد التغيير",action:async()=>{setConfirm(null);await changeAppointment(a,s);}})} className={"rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40 "+((a.status||"pending")===s?"bg-teal-100 text-teal-800":"border border-slate-200 text-slate-600 hover:border-teal-300")}>{statusLabel[s]}</button>)}</div>
            </article>)}
            {filteredAppointments.length===0&&<p className="rounded-2xl bg-white p-10 text-center text-slate-400">لا توجد حجوزات مطابقة.</p>}
          </div>}
          {tab==="users"&&<div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
              <label className="flex items-center gap-2 text-xs font-black text-slate-600"><input type="checkbox" checked={filteredProfiles.filter(p=>p.role!=="admin"&&p.id!==adminUserId).length>0&&filteredProfiles.filter(p=>p.role!=="admin"&&p.id!==adminUserId).every(p=>selectedAccountIds.includes(p.id))} onChange={e=>setSelectedAccountIds(e.target.checked?filteredProfiles.filter(p=>p.role!=="admin"&&p.id!==adminUserId).map(p=>p.id):[])} /> تحديد كل الأطباء والمرضى ({filteredProfiles.filter(p=>p.role!=="admin"&&p.id!==adminUserId).length})</label>
              <button disabled={busyId!==""||selectedAccountIds.length===0} onClick={()=>requestBulkDelete(selectedAccountIds.filter(id=>profiles.some(p=>p.id===id&&p.role!=="admin")),[],"حذف الحسابات المحددة")} className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white disabled:opacity-40"><Trash2 size={14}/> حذف المحدد</button>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-3 border-b bg-white px-4 py-3 text-xs font-black text-slate-500"><span>المستخدم</span><span>الإجراءات</span></div>
            {filteredProfiles.map(p=><div key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-4 py-4 text-sm last:border-0">
              <span className="flex min-w-0 items-center gap-2">
                {p.role!=="admin"&&p.id!==adminUserId&&<input type="checkbox" checked={selectedAccountIds.includes(p.id)} onChange={e=>setSelectedAccountIds(v=>e.target.checked?[...new Set([...v,p.id])]:v.filter(id=>id!==p.id))} aria-label={"تحديد "+(p.full_name||p.role)}/>}
                <UserRound size={17} className="shrink-0 text-teal-700"/>
                <span className="min-w-0"><b className="block truncate">{p.full_name||"بدون اسم"}</b><small className="block truncate text-[10px] text-slate-400">{p.id.slice(0,8)} · {p.phone||"بدون هاتف"}</small><small className="block text-[10px] text-slate-500">{p.role==="dentist"?"طبيب":p.role==="patient"?"مريض":"مدير"}{p.is_suspended?" · محظور":""}</small></span>
              </span>
              <span className="flex items-center gap-2">
                {p.role!=="admin"&&p.id!==adminUserId&&<button disabled={busyId!==""} onClick={()=>requestBulkDelete([p.id],[],"حذف حساب المستخدم")} className="flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-40"><Trash2 size={13}/> حذف</button>}
                <button disabled={busyId===p.id||p.role==="admin"||p.id===adminUserId} onClick={()=>void toggleUserSuspension(p)} className={"rounded-lg px-3 py-2 text-xs font-black disabled:opacity-30 "+(p.is_suspended?"border border-emerald-200 bg-emerald-50 text-emerald-700":"border border-rose-200 bg-rose-50 text-rose-700")}>{busyId===p.id?"جارٍ...":p.is_suspended?"فك الحظر":"حظر الحساب"}</button>
              </span>
            </div>)}
            {filteredProfiles.length===0&&<p className="p-10 text-center text-slate-400">لا توجد نتائج.</p>}
          </div>}
        </>}
      </section>
    </div>
    <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-400">Dental World · لوحة الإدارة · © {new Date().getFullYear()}</footer>
    <ConfirmationDialog open={!!confirm} title={confirm?.title||""} message={confirm?.message||""} confirmLabel={confirm?.label||"تأكيد"} tone={confirm?.tone||"success"} busy={!!busyId} onConfirm={()=>{if(confirm)void confirm.action();}} onCancel={()=>setConfirm(null)}/>
  </main>;
}
