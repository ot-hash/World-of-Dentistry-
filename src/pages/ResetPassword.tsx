import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { updatePassword } from "../lib/auth";

export default function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    let resolved = false;

    const finish = (hasSession: boolean, message = "") => {
      if (!active || resolved) return;
      resolved = true;
      setSessionReady(hasSession);
      if (message) setError(message);
      setChecking(false);
    };

    // Subscribe before exchanging callback parameters so the recovery event
    // cannot be missed during application startup.
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && active) finish(Boolean(session));
    });

    async function initializeRecovery() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const tokenHash = params.get("token_hash");
      const type = params.get("type");

      if (code) {
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;
        if (exchangeError || !data.session) {
          finish(false, "تعذر التحقق من رابط الاستعادة. اطلب رابطاً جديداً وحاول مرة أخرى.");
          return;
        }
        finish(true);
        window.history.replaceState({}, document.title, "/reset-password");
        return;
      }

      if (tokenHash && type === "recovery") {
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: "recovery",
        });
        if (!active) return;
        if (verifyError || !data.session) {
          finish(false, "رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.");
          return;
        }
        finish(true);
        window.history.replaceState({}, document.title, "/reset-password");
        return;
      }

      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active || resolved) return;
      if (data.session) {
        finish(true);
      } else if (sessionError) {
        finish(false, "تعذر التحقق من رابط الاستعادة. اطلب رابطاً جديداً.");
      } else {
        // Give Supabase's automatic URL-session detection a moment to finish.
        window.setTimeout(async () => {
          if (!active || resolved) return;
          const latest = await supabase.auth.getSession();
          if (!active || resolved) return;
          finish(Boolean(latest.data.session), latest.error
            ? "تعذر التحقق من رابط الاستعادة. اطلب رابطاً جديداً."
            : "رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.");
        }, 1200);
      }
    }

    void initializeRecovery();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (password.length < 8) {
      setError("كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف");
      return;
    }
    if (password !== confirmPassword) {
      setError("كلمتا المرور غير متطابقتين");
      return;
    }

    setLoading(true);
    try {
      await updatePassword(password);
      // A recovery token creates a temporary authenticated session in Supabase.
      // End it after the password changes so the user must explicitly sign in.
      try { await supabase.auth.signOut(); } catch { /* password update already succeeded */ }
      try { sessionStorage.removeItem("dental-world-password-recovery"); } catch { /* ignore unavailable storage */ }
      setSuccess("تم تحديث كلمة المرور بنجاح. سجّل الدخول الآن باستخدام كلمة المرور الجديدة.");
      window.setTimeout(() => navigate("/login", { replace: true }), 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحديث كلمة المرور");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-100 p-7 sm:p-9">
        <Link to="/" className="block text-center mb-8">
          <div className="text-4xl mb-2">🦷</div>
          <h1 className="text-3xl font-extrabold text-teal-700">Dental World</h1>
          <p className="text-slate-500 mt-2">عالم طب الأسنان</p>
        </Link>
        <h2 className="text-2xl font-bold text-slate-800 mb-3">تعيين كلمة مرور جديدة</h2>
        {checking ? (
          <p className="text-slate-500 py-4">جارٍ التحقق من رابط الاستعادة...</p>
        ) : !sessionReady ? (
          <div className="space-y-4">
            <p className="text-red-700 bg-red-50 rounded-xl p-3 text-sm">
              رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة تسجيل الدخول.
            </p>
            <Link to="/login" className="block text-center text-teal-700 font-bold">العودة إلى تسجيل الدخول</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold mb-2">كلمة المرور الجديدة</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
                className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
                placeholder="8 أحرف على الأقل"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2">تأكيد كلمة المرور</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
                className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
                placeholder="أعد كتابة كلمة المرور"
              />
            </div>
            {error && <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded-xl">{error}</p>}
            {success && <p role="status" className="text-sm text-green-700 bg-green-50 p-3 rounded-xl">{success}</p>}
            <button type="submit" disabled={loading} className="w-full bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold rounded-xl py-3">
              {loading ? "يرجى الانتظار..." : "حفظ كلمة المرور الجديدة"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
