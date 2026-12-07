import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Home, Clock3 } from "lucide-react";
import { supabase } from "../lib/supabase";

type Application = { id: string; full_name: string; status: string; admin_note: string | null };

const IDLE_LIMIT = 60;
const WARNING_AT = 50;

export default function DentistApplicationStatus() {
  const navigate = useNavigate();
  const [application, setApplication] = useState<Application | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(IDLE_LIMIT);
  const lastActivity = useRef(Date.now());
  const signingOut = useRef(false);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let refreshTimer: number | undefined;

    const refresh = async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !auth.user) {
        navigate("/login", { replace: true });
        return;
      }
      const { data, error: appError } = await supabase.from("dentist_applications")
        .select("id,full_name,status,admin_note").eq("user_id", auth.user.id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (appError) { setError("تعذر تحميل حالة طلبك: " + appError.message); setLoading(false); return; }
      if (!data) { navigate("/register-dentist", { replace: true }); return; }
      const current = data as Application;
      setApplication(current); setError("");
      if (current.status === "approved") {
        const { data: dentist, error: dentistError } = await supabase.from("dentists")
          .select("id,is_approved,is_active").eq("user_id", auth.user.id).maybeSingle();
        if (!active) return;
        if (!dentistError && dentist?.is_approved && dentist?.is_active) {
          navigate("/dentist/schedule", { replace: true }); return;
        }
        if (dentistError) setError("تم تحديث الطلب، لكن تعذر التحقق من ملف الطبيب. " + dentistError.message);
      }
      setLoading(false);
    };

    void refresh();
    void supabase.auth.getUser().then(({ data }) => {
      const userId = data.user?.id;
      if (!userId || !active) return;
      channel = supabase.channel("dentist-application-status-" + userId)
        .on("postgres_changes", { event: "*", schema: "public", table: "dentist_applications", filter: "user_id=eq." + userId }, () => { void refresh(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "dentists", filter: "user_id=eq." + userId }, () => { void refresh(); })
        .subscribe();
    });
    refreshTimer = window.setInterval(() => { void refresh(); }, 10000);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => { active = false; if (refreshTimer !== undefined) window.clearInterval(refreshTimer); window.removeEventListener("focus", onFocus); if (channel) void supabase.removeChannel(channel); };
  }, [navigate]);

  useEffect(() => {
    if (application?.status !== "pending") return;
    const events = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    const recordActivity = () => { lastActivity.current = Date.now(); setSecondsLeft(IDLE_LIMIT); };
    events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, IDLE_LIMIT - Math.floor((Date.now() - lastActivity.current) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && !signingOut.current) {
        signingOut.current = true;
        void supabase.auth.signOut().finally(() => navigate("/login?reason=idle", { replace: true }));
      }
    }, 500);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        const remaining = Math.max(0, IDLE_LIMIT - Math.floor((Date.now() - lastActivity.current) / 1000));
        if (remaining <= 0 && !signingOut.current) {
          signingOut.current = true;
          void supabase.auth.signOut().finally(() => navigate("/login?reason=idle", { replace: true }));
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { events.forEach(event => window.removeEventListener(event, recordActivity)); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [navigate]);

  async function logout() {
    if (signingOut.current) return;
    signingOut.current = true;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) { signingOut.current = false; setError("تعذر تسجيل الخروج: " + signOutError.message); return; }
    navigate("/login", { replace: true });
  }

  const rejected = application?.status === "rejected";
  const warning = secondsLeft <= IDLE_LIMIT - WARNING_AT && secondsLeft > 0;
  return (
    <main dir="rtl" className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50 to-cyan-50 px-4 py-10 text-slate-800">
      <section className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
        <div className="bg-gradient-to-l from-[#073b3b] to-[#0e9189] px-7 py-7 text-center text-white">
          <div className="text-4xl">🦷</div><h1 className="mt-2 text-2xl font-black">Dental World</h1><p className="mt-1 text-sm text-teal-50">بوابة طلب انضمام الطبيب</p>
        </div>
        <div className="p-7 text-center sm:p-9">
          {loading ? <p className="py-8 text-sm font-semibold text-slate-500">جارٍ التحقق من حالة طلبك...</p> : rejected ? <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-3xl">!</div>
            <h2 className="mt-5 text-xl font-black text-rose-800">لم تتم الموافقة على طلب الانضمام</h2>
            <p className="mt-3 leading-7 text-slate-600">د. {application?.full_name}، تمت مراجعة طلبك ولم تتم الموافقة عليه حالياً.</p>
            {application?.admin_note && <p className="mt-4 rounded-xl bg-rose-50 p-4 text-sm leading-7 text-rose-800">ملاحظة الإدارة: {application.admin_note}</p>}
          </> : <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-3xl">⏳</div>
            <h2 className="mt-5 text-xl font-black text-amber-800">طلب انضمامك قيد المعالجة</h2>
            <p className="mt-3 leading-8 text-slate-600">أهلاً د. {application?.full_name || ""}، استلمنا طلبك بنجاح. تراجع الإدارة بيانات الطبيب وإثبات الدفع حالياً.</p>
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-7 text-amber-900">عيادتك غير ظاهرة للمرضى في الوقت الحالي، ولن تتمكن من استخدام الحجوزات أو أدوات لوحة الطبيب حتى اعتماد الطلب.</div>
            <p className="mt-4 text-xs leading-6 text-slate-400">سيتم تحديث هذه الصفحة تلقائياً بعد صدور قرار الإدارة.</p>
          </>}
          {warning && <p role="alert" className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900"><Clock3 size={16}/> سيتم تسجيل خروجك بعد {secondsLeft} ثانية لعدم النشاط.</p>}
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm leading-6 text-rose-700">{error}</p>}
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => navigate("/", { replace: true })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3.5 font-black text-white transition hover:bg-teal-800"><Home size={17}/>العودة للرئيسية</button>
            <button type="button" onClick={() => void logout()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3.5 font-black text-rose-700 transition hover:bg-rose-100"><LogOut size={17}/>تسجيل الخروج</button>
          </div>
        </div>
      </section>
    </main>
  );
}
