import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { requestPasswordReset, resendSignupConfirmation, signIn, signUp } from "../lib/auth";
import { supabase } from "../lib/supabase";
import LegalConsent from "../components/LegalConsent";
import { legalSignupMetadata } from "../lib/legal";

type FormMode = "login" | "register" | "forgot";

function readableAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  const normalized = message.toLowerCase();
  if (normalized.includes("rate limit") || normalized.includes("over_email_send_rate_limit") || normalized.includes("email rate limit exceeded")) {
    return "وصلنا مؤقتاً إلى حد إرسال رسائل التأكيد المسموح به. لم نفقد بياناتك؛ انتظر قليلاً ثم أعد المحاولة. وعند الإطلاق سنراجع إعدادات البريد لتناسب عدد المستخدمين.";
  }
  if (normalized.includes("already registered") || normalized.includes("user already exists")) {
    return "هذا البريد مسجل بالفعل. سجّل الدخول أو استخدم خيار «نسيت كلمة المرور».";
  }
  if (normalized.includes("failed to fetch") || normalized.includes("network") || normalized.includes("timeout")) {
    return "تعذر الاتصال بالخادم حالياً. تحقق من الإنترنت ثم أعد المحاولة، ولن يتم إرسال الطلب مرتين أثناء معالجة العملية.";
  }
  return message || "حدث خطأ غير متوقع. حاول مرة أخرى.";
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const returnToDentistRegistration = (location.state as { from?: string } | null)?.from === "/register-dentist";
  const [mode, setMode] = useState<FormMode>("login");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [resendingConfirmation, setResendingConfirmation] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [authCooldown, setAuthCooldown] = useState(0);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setTimeout(() => setResendCountdown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    if (authCooldown <= 0) return;
    const timer = window.setTimeout(() => setAuthCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [authCooldown]);

  const normalizedEmail = email.trim().toLowerCase();
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
  const normalizedPhone = phone.replace(/[\s()-]/g, "").replace(/^00218/, "+218").replace(/^218/, "+218").replace(/^0(?=9\d{8}$)/, "+218");

  function changeMode(nextMode: FormMode) {
    setMode(nextMode);
    setError("");
    setSuccess("");
    setPassword("");
    setLegalAccepted(false);
    setConfirmationPending(false);
    setResendCountdown(0);
  }

  async function resendConfirmation() {
    if (!emailLooksValid || resendCountdown > 0 || resendingConfirmation) return;
    setResendingConfirmation(true);
    setError("");
    try {
      await resendSignupConfirmation(normalizedEmail);
      setResendCountdown(60);
      setSuccess("تم قبول طلب إعادة إرسال رسالة التأكيد. افحص الوارد والرسائل غير المرغوب فيها.");
    } catch (err) {
      setError(readableAuthError(err));
    } finally {
      setResendingConfirmation(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!emailLooksValid) {
      setError("يرجى إدخال بريد إلكتروني صحيح، مثل name@example.com");
      return;
    }

    if ((mode === "register" || mode === "forgot") && authCooldown > 0) return;

    if (mode === "register" && !legalAccepted) {
      setError("يجب الموافقة على شروط الاستخدام وسياسة الخصوصية قبل إنشاء الحساب.");
      return;
    }

    if (mode !== "forgot" && password.length < (mode === "register" ? 8 : 6)) {
      setError(mode === "register" ? "كلمة المرور يجب ألا تقل عن 8 أحرف." : "كلمة المرور يجب أن تكون 6 أحرف على الأقل");
      return;
    }

    setLoading(true);
    if (mode === "register" || mode === "forgot") setAuthCooldown(60);

    try {
      if (mode === "forgot") {
        await requestPasswordReset(normalizedEmail);
        setSuccess("إذا كان البريد مسجلاً لدينا، ستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور. تحقق أيضاً من مجلد الرسائل غير المرغوب فيها.");
      } else if (mode === "register") {
        if (!fullName.trim()) {
          throw new Error("يرجى كتابة الاسم الكامل");
        }

        if (!/^\+2189\d{8}$/.test(normalizedPhone)) {
          throw new Error("يرجى إدخال رقم هاتف ليبي صحيح، مثل 0912345678");
        }

        const result = await signUp(normalizedEmail, password, fullName.trim(), normalizedPhone, {
          metadata: legalSignupMetadata("patient"),
        });

        if (!result.session) {
          const alreadyRegistered = !!result.user && Array.isArray(result.user.identities) && result.user.identities.length === 0;
          if (alreadyRegistered) {
            setConfirmationPending(false);
            setSuccess("هذا البريد مرتبط بحساب موجود بالفعل؛ لم يتم إنشاء حساب جديد ولم نرسل رسالة تأكيد جديدة. سجّل الدخول أو استخدم «نسيت كلمة المرور؟» إذا كان الحساب لك.");
            return;
          }
          setConfirmationPending(true);
          setResendCountdown(60);
          setSuccess("تم إنشاء الحساب. أرسلنا طلب تأكيد البريد الإلكتروني؛ افحص الوارد والرسائل غير المرغوب فيها. يمكنك طلب رسالة أخرى بعد انتهاء المؤقت.");
        } else {
          navigate(returnToDentistRegistration ? "/register-dentist" : "/appointments");
        }
      } else {
        const result = await signIn(normalizedEmail, password, rememberMe);
        const user = result.user;

        if (!user) {
          throw new Error("تعذر التحقق من الحساب");
        }

        // Resolve the account role and dentist application state with parallel reads.
        // These reads are independent after authentication and preserve the same access checks.
        const [profileResult, dentistResult, applicationResult] = await Promise.all([
          supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
          supabase.from("dentists").select("id").eq("user_id", user.id).eq("is_approved", true).eq("is_active", true).maybeSingle(),
          supabase.from("dentist_applications").select("id,status").eq("user_id", user.id)
            .in("status", ["pending", "rejected"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (dentistResult.error) throw dentistResult.error;
        if (applicationResult.error) throw applicationResult.error;
        const profile = profileResult.data;
        const dentist = dentistResult.data;
        const latestApplication = applicationResult.data;
        if (profile?.role === "admin") { navigate("/admin"); return; }
        if (dentist) { navigate("/dentist/schedule"); return; }
        // Keep pending and rejected dentist accounts in the dentist application flow.
        if (latestApplication) { navigate("/dentist/status", { replace: true }); return; }
        // A rejected dentist keeps the same Auth account; after the rejection data is purged, role=dentist lets them restart with the same email/password.
        if (profile?.role === "dentist") { navigate("/dentist/status", { replace: true }); return; }
        if (returnToDentistRegistration) { navigate("/register-dentist?resume=existing-account"); return; }
        navigate("/appointments");
      }
    } catch (err) {
      setError(readableAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  const heading =
    mode === "register"
      ? "إنشاء حساب جديد"
      : mode === "forgot"
        ? "استعادة كلمة المرور"
        : "مرحباً بعودتك";

  const description =
    mode === "register"
      ? "أنشئ حسابك للوصول إلى خدماتنا وحجز المواعيد"
      : mode === "forgot"
        ? "أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور"
        : "سجل الدخول لمتابعة مواعيدك وخدماتك";

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10 auth-page"
    >
      <section className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-100 p-7 sm:p-9">
        <Link to="/" className="block text-center mb-8">
          <div className="text-4xl mb-2">🦷</div>
          <h1 className="text-3xl font-extrabold text-teal-700">Dental World</h1>
          <p className="text-slate-500 mt-2">عالم طب الأسنان</p>
        </Link>

        <h2 className="text-2xl font-bold text-slate-800 mb-2">{heading}</h2>
        <p className="text-slate-500 text-sm mb-7">{description}</p>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {mode === "register" && (
            <>
              <div>
                <label className="block text-sm font-semibold mb-2">الاسم الكامل</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="اكتب اسمك الكامل"
                  autoComplete="name"
                  required
                  className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2">رقم الهاتف</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912345678"
                  autoComplete="tel"
                  inputMode="tel"
                  required
                  className="w-full rounded-xl border border-slate-200 p-3 text-left outline-none focus:border-teal-600"
                />
                <p className="text-xs text-slate-500 mt-1">رقم ليبي للتواصل معك، دون رمز تحقق</p>
              </div>
            </>
          )}

          {mode === "register" && (
            <LegalConsent checked={legalAccepted} onChange={setLegalAccepted} subject="patient" />
          )}

          <div>
            <label className="block text-sm font-semibold mb-2">البريد الإلكتروني</label>
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value.replace(/\s/g, "").toLowerCase())}
              onBlur={() => setEmail((value) => value.trim().toLowerCase())}
              placeholder="example@email.com"
              autoComplete="email"
              autoCapitalize="none"
              inputMode="email"
              spellCheck={false}
              required
              className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <label className="block text-sm font-semibold mb-2">كلمة المرور</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  minLength={mode === "register" ? 8 : 6}
                  required
                  className="w-full rounded-xl border border-slate-200 p-3 pl-12 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  aria-pressed={showPassword}
                  className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
          )}

          {mode === "login" && (
            <>
              <div className="flex justify-between items-center gap-3">
                <label className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-teal-700"
                  />
                  <span>تذكرني على هذا الجهاز</span>
                </label>
                <button
                  type="button"
                  onClick={() => changeMode("forgot")}
                  className="text-sm font-bold text-teal-700"
                >
                  نسيت كلمة المرور؟
                </button>
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded-xl">
              {error}
            </p>
          )}

          {success && (
            <p role="status" className="text-sm text-green-700 bg-green-50 p-3 rounded-xl">
              {success}
            </p>
          )}

          {mode === "register" && confirmationPending && (
            <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-3">
              <button
                type="button"
                onClick={() => void resendConfirmation()}
                disabled={resendingConfirmation || resendCountdown > 0 || !emailLooksValid}
                className="w-full rounded-lg border border-teal-300 bg-white px-4 py-3 text-sm font-extrabold text-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resendingConfirmation ? "جارٍ إرسال طلب التأكيد..." : resendCountdown > 0 ? `إعادة إرسال رسالة التأكيد بعد ${resendCountdown} ثانية` : "إعادة إرسال رسالة تأكيد البريد"}
              </button>
              <p className="text-center text-xs leading-5 text-teal-800">يمكن إعادة الإرسال بعد دقيقة، وبحد أقصى 5 رسائل خلال 24 ساعة لهذا البريد. وحد التسجيل منفصل عن حد استعادة كلمة المرور.</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || ((mode === "register" || mode === "forgot") && authCooldown > 0)}
            className="w-full bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold rounded-xl py-3"
          >
            {loading
              ? "يرجى الانتظار..."
              : mode === "register"
                ? authCooldown > 0 ? `إنشاء الحساب بعد ${authCooldown} ثانية` : "إنشاء الحساب"
                : mode === "forgot"
                  ? authCooldown > 0 ? `إعادة الإرسال بعد ${authCooldown} ثانية` : "إرسال رابط الاستعادة"
                  : "تسجيل الدخول"}
          </button>
        </form>

        <div className="text-center mt-7 text-sm text-slate-600">
          {mode === "forgot" ? (
            <button
              type="button"
              onClick={() => changeMode("login")}
              className="text-teal-700 font-bold"
            >
              العودة إلى تسجيل الدخول
            </button>
          ) : (
            <>
              {mode === "register" ? "لديك حساب بالفعل؟" : "ليس لديك حساب؟"}
              <button
                type="button"
                onClick={() => changeMode(mode === "register" ? "login" : "register")}
                className="text-teal-700 font-bold mr-2"
              >
                {mode === "register" ? "تسجيل الدخول" : "إنشاء حساب"}
              </button>
            </>
          )}
        </div>

        <Link to="/" className="block text-center text-sm text-slate-400 mt-6">
          العودة إلى الرئيسية
        </Link>
      </section>
    </main>
  );
}
