import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

const DEFAULT_WARNING_TIME = 55 * 60 * 1000;
const DEFAULT_LOGOUT_TIME = 60 * 60 * 1000;
const PENDING_WARNING_TIME = 50 * 1000;
const PENDING_LOGOUT_TIME = 60 * 1000;

export default function SessionManager() {
  const navigate = useNavigate();
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5 * 60);

  const lastActivity = useRef(Date.now());
  const warningTimer = useRef<number | null>(null);
  const logoutTimer = useRef<number | null>(null);
  const countdownTimer = useRef<number | null>(null);
  const policyTimer = useRef<number | null>(null);
  const authenticated = useRef(false);
  const loggingOut = useRef(false);
  const userId = useRef<string | null>(null);
  const idleLimit = useRef(DEFAULT_LOGOUT_TIME);
  const warningAt = useRef(DEFAULT_WARNING_TIME);

  const clearTimers = useCallback(() => {
    if (warningTimer.current !== null) window.clearTimeout(warningTimer.current);
    if (logoutTimer.current !== null) window.clearTimeout(logoutTimer.current);
    if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
  }, []);

  const logout = useCallback(async () => {
    if (!authenticated.current || loggingOut.current) return;
    loggingOut.current = true;
    clearTimers();
    setShowWarning(false);
    try {
      await supabase.auth.signOut();
    } finally {
      authenticated.current = false;
      loggingOut.current = false;
      userId.current = null;
      navigate("/login?reason=idle", { replace: true });
    }
  }, [clearTimers, navigate]);

  const checkInactivity = useCallback(() => {
    if (!authenticated.current) return;
    const elapsed = Date.now() - lastActivity.current;
    const remaining = idleLimit.current - elapsed;
    if (remaining <= 0) {
      void logout();
      return;
    }
    if (remaining <= idleLimit.current - warningAt.current) {
      setShowWarning(true);
      setSecondsLeft(Math.ceil(remaining / 1000));
    }
  }, [logout]);

  const startTimers = useCallback(() => {
    clearTimers();
    if (!authenticated.current) return;
    const elapsed = Date.now() - lastActivity.current;
    const limit = idleLimit.current;
    const warning = warningAt.current;
    if (elapsed >= limit) {
      void logout();
      return;
    }
    if (elapsed >= warning) {
      setShowWarning(true);
      setSecondsLeft(Math.ceil((limit - elapsed) / 1000));
    } else {
      setShowWarning(false);
    }
    warningTimer.current = window.setTimeout(() => {
      setShowWarning(true);
      checkInactivity();
    }, Math.max(0, warning - elapsed));
    logoutTimer.current = window.setTimeout(() => {
      void logout();
    }, Math.max(0, limit - elapsed));
  }, [checkInactivity, clearTimers, logout]);

  const refreshIdlePolicy = useCallback(async (id: string, resetActivity = false) => {
    const { data } = await supabase.from("dentist_applications")
      .select("status").eq("user_id", id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!authenticated.current || userId.current !== id) return;
    const pending = data?.status === "pending";
    const nextLimit = pending ? PENDING_LOGOUT_TIME : DEFAULT_LOGOUT_TIME;
    const nextWarning = pending ? PENDING_WARNING_TIME : DEFAULT_WARNING_TIME;
    const changed = idleLimit.current !== nextLimit || warningAt.current !== nextWarning;
    idleLimit.current = nextLimit;
    warningAt.current = nextWarning;
    if (resetActivity) lastActivity.current = Date.now();
    if (changed || resetActivity) startTimers();
  }, [startTimers]);

  const recordActivity = useCallback(() => {
    if (!authenticated.current || loggingOut.current) return;
    lastActivity.current = Date.now();
    setShowWarning(false);
    startTimers();
  }, [startTimers]);

  const extendSession = useCallback(() => {
    recordActivity();
  }, [recordActivity]);

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      authenticated.current = !!data.session;
      userId.current = data.session?.user.id || null;
      if (data.session?.user.id) {
        await refreshIdlePolicy(data.session.user.id, true);
      } else {
        idleLimit.current = DEFAULT_LOGOUT_TIME;
        warningAt.current = DEFAULT_WARNING_TIME;
      }
    }
    void initialize();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      authenticated.current = !!session;
      userId.current = session?.user.id || null;
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        lastActivity.current = Date.now();
        loggingOut.current = false;
      }
      if (!session) {
        clearTimers();
        setShowWarning(false);
        idleLimit.current = DEFAULT_LOGOUT_TIME;
        warningAt.current = DEFAULT_WARNING_TIME;
      } else {
        void refreshIdlePolicy(session.user.id, event === "SIGNED_IN" || event === "INITIAL_SESSION");
      }
    });

    const events = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }));
    const handleVisibility = () => {
      if (document.visibilityState === "visible") checkInactivity();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    policyTimer.current = window.setInterval(() => {
      if (authenticated.current && userId.current) void refreshIdlePolicy(userId.current);
    }, 8000);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      clearTimers();
      if (policyTimer.current !== null) window.clearInterval(policyTimer.current);
      events.forEach(event => window.removeEventListener(event, recordActivity));
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshIdlePolicy, recordActivity, checkInactivity, clearTimers]);

  useEffect(() => {
    if (!showWarning) return;
    countdownTimer.current = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((idleLimit.current - (Date.now() - lastActivity.current)) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) void logout();
    }, 1000);
    return () => {
      if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    };
  }, [showWarning, logout]);

  if (!showWarning) return null;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const pendingDoctorSession = idleLimit.current === PENDING_LOGOUT_TIME;

  return (
    <div dir="rtl" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4">
      <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
        <div className="mb-4 text-center text-5xl">⏰</div>
        <h2 className="mb-3 text-center text-xl font-extrabold text-slate-800">تنبيه انتهاء الجلسة</h2>
        <p className="mb-5 text-center leading-7 text-slate-600">
          {pendingDoctorSession
            ? "طلب انضمام الطبيب لا يزال قيد المراجعة. سيتم تسجيل خروجك بعد دقيقة واحدة من عدم النشاط."
            : "لم نرصد أي نشاط لفترة من الوقت. سيتم تسجيل خروجك تلقائياً لحماية حسابك."}
        </p>
        <div className="mb-6 text-center text-3xl font-extrabold text-teal-700">
          {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
        </div>
        <button type="button" onClick={extendSession} className="w-full rounded-xl bg-teal-700 py-3 font-bold text-white hover:bg-teal-800">
          أنا ما زلت هنا، تمديد الجلسة
        </button>
        <button type="button" onClick={() => void logout()} className="mt-3 w-full rounded-xl border border-slate-200 py-3 font-bold text-slate-600">
          تسجيل الخروج الآن
        </button>
      </section>
    </div>
  );
}
