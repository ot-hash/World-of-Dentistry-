import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

const WARNING_AFTER_MS = 55 * 60 * 1000;
const LOGOUT_AFTER_MS = 60 * 60 * 1000;

export default function SessionManager() {
  const navigate = useNavigate();
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5 * 60);

  const lastActivity = useRef(Date.now());
  const warningTimer = useRef<number | null>(null);
  const logoutTimer = useRef<number | null>(null);
  const countdownTimer = useRef<number | null>(null);
  const authenticated = useRef(false);
  const loggingOut = useRef(false);

  const clearTimers = useCallback(() => {
    if (warningTimer.current !== null) window.clearTimeout(warningTimer.current);
    if (logoutTimer.current !== null) window.clearTimeout(logoutTimer.current);
    if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    warningTimer.current = null;
    logoutTimer.current = null;
    countdownTimer.current = null;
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
      navigate("/login?reason=idle", { replace: true });
    }
  }, [clearTimers, navigate]);

  const checkInactivity = useCallback(() => {
    if (!authenticated.current) return;
    const elapsed = Date.now() - lastActivity.current;
    const remaining = LOGOUT_AFTER_MS - elapsed;

    if (remaining <= 0) {
      void logout();
      return;
    }

    if (elapsed >= WARNING_AFTER_MS) {
      setSecondsLeft(Math.ceil(remaining / 1000));
      setShowWarning(true);
    }
  }, [logout]);

  const scheduleTimers = useCallback(() => {
    clearTimers();
    if (!authenticated.current) return;

    const elapsed = Date.now() - lastActivity.current;
    const remaining = LOGOUT_AFTER_MS - elapsed;

    if (remaining <= 0) {
      void logout();
      return;
    }

    if (elapsed >= WARNING_AFTER_MS) {
      setSecondsLeft(Math.ceil(remaining / 1000));
      setShowWarning(true);
    } else {
      setShowWarning(false);
      warningTimer.current = window.setTimeout(() => {
        checkInactivity();
      }, WARNING_AFTER_MS - elapsed);
    }

    logoutTimer.current = window.setTimeout(() => {
      void logout();
    }, remaining);
  }, [checkInactivity, clearTimers, logout]);

  const recordActivity = useCallback(() => {
    if (!authenticated.current || loggingOut.current) return;
    lastActivity.current = Date.now();
    setShowWarning(false);
    scheduleTimers();
  }, [scheduleTimers]);

  const extendSession = useCallback(() => {
    recordActivity();
  }, [recordActivity]);

  useEffect(() => {
    let mounted = true;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      authenticated.current = !!session;

      if (!session) {
        clearTimers();
        setShowWarning(false);
        loggingOut.current = false;
        return;
      }

      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        lastActivity.current = Date.now();
        loggingOut.current = false;
      }

      scheduleTimers();
    });

    async function initialize() {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      authenticated.current = !!data.session;
      if (data.session) {
        lastActivity.current = Date.now();
        scheduleTimers();
      }
    }
    void initialize();

    const events = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }));

    const handleVisibility = () => {
      if (document.visibilityState === "visible") checkInactivity();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      clearTimers();
      events.forEach(event => window.removeEventListener(event, recordActivity));
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [scheduleTimers, recordActivity, checkInactivity, clearTimers]);

  useEffect(() => {
    if (!showWarning) return;

    countdownTimer.current = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((LOGOUT_AFTER_MS - (Date.now() - lastActivity.current)) / 1000)
      );
      setSecondsLeft(remaining);
      if (remaining <= 0) void logout();
    }, 1000);

    return () => {
      if (countdownTimer.current !== null) {
        window.clearInterval(countdownTimer.current);
        countdownTimer.current = null;
      }
    };
  }, [showWarning, logout]);

  if (!showWarning) return null;

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;

  return (
    <div dir="rtl" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4">
      <section className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
        <div className="mb-4 text-center text-5xl">⏰</div>
        <h2 className="mb-3 text-center text-xl font-extrabold text-slate-800">تنبيه انتهاء الجلسة</h2>
        <p className="mb-5 text-center leading-7 text-slate-600">
          لم نرصد أي نشاط لفترة من الوقت. سيتم تسجيل خروجك تلقائياً بعد 60 دقيقة من عدم النشاط لحماية حسابك.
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
