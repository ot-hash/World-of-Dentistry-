import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { signIn, signUp } from "../lib/auth";
import { supabase } from "../lib/supabase";

export default function Login() {
  const navigate = useNavigate();

  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      if (isRegister) {
        if (!fullName.trim()) {
          throw new Error("يرجى كتابة الاسم الكامل");
        }

        const result = await signUp(
          email,
          password,
          fullName.trim()
        );

        if (!result.session) {
          setSuccess(
            "تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيد التسجيل."
          );
        } else {
          navigate("/appointments");
        }
      } else {
        const result = await signIn(
          email,
          password,
          rememberMe
        );

        const user = result.user;

        if (!user) {
          throw new Error("تعذر التحقق من الحساب");
        }

        const { data: dentist, error: dentistError } =
          await supabase
            .from("dentists")
            .select("id")
            .eq("user_id", user.id)
            .eq("is_approved", true)
            .maybeSingle();

        if (dentistError) {
          throw dentistError;
        }

        if (dentist) {
          navigate("/dentist/schedule");
        } else {
          navigate("/appointments");
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ، حاول مرة أخرى"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10"
    >
      <section className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-100 p-7 sm:p-9">
        <Link to="/" className="block text-center mb-8">
          <div className="text-4xl mb-2">🦷</div>
          <h1 className="text-3xl font-extrabold text-teal-700">
            Dental World
          </h1>
          <p className="text-slate-500 mt-2">
            عالم طب الأسنان
          </p>
        </Link>

        <h2 className="text-2xl font-bold text-slate-800 mb-2">
          {isRegister ? "إنشاء حساب جديد" : "مرحباً بعودتك"}
        </h2>

        <p className="text-slate-500 text-sm mb-7">
          {isRegister
            ? "أنشئ حسابك للوصول إلى خدماتنا وحجز المواعيد"
            : "سجل الدخول لمتابعة مواعيدك وخدماتك"}
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          {isRegister && (
            <div>
              <label className="block text-sm font-semibold mb-2">
                الاسم الكامل
              </label>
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
          )}

          <div>
            <label className="block text-sm font-semibold mb-2">
              البريد الإلكتروني
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@email.com"
              autoComplete="email"
              required
              className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-2">
              كلمة المرور
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="أدخل كلمة المرور"
              autoComplete={
                isRegister ? "new-password" : "current-password"
              }
              minLength={6}
              required
              className="w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-teal-600"
            />
          </div>

          {!isRegister && (
            <label className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-teal-700"
              />
              <span>تذكرني على هذا الجهاز</span>
            </label>
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 p-3 rounded-xl">
              {error}
            </p>
          )}

          {success && (
            <p className="text-sm text-green-700 bg-green-50 p-3 rounded-xl">
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold rounded-xl py-3"
          >
            {loading
              ? "يرجى الانتظار..."
              : isRegister
                ? "إنشاء الحساب"
                : "تسجيل الدخول"}
          </button>
        </form>

        <div className="text-center mt-7 text-sm text-slate-600">
          {isRegister ? "لديك حساب بالفعل؟" : "ليس لديك حساب؟"}
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError("");
              setSuccess("");
            }}
            className="text-teal-700 font-bold mr-2"
          >
            {isRegister ? "تسجيل الدخول" : "إنشاء حساب"}
          </button>
        </div>

        <Link
          to="/"
          className="block text-center text-sm text-slate-400 mt-6"
        >
          العودة إلى الرئيسية
        </Link>
      </section>
    </main>
  );
      }
