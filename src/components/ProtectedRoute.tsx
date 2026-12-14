import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

type AccessState = "loading" | "allowed" | "denied" | "pending" | "error" | "wrong-role-patient" | "wrong-role-dentist" | "wrong-role-admin" | "suspended" | "recovery";
type ProtectedRouteProps = { children: ReactNode; requiredRole?: "patient" | "dentist" };

export default function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const [state, setState] = useState<AccessState>("loading");

  useEffect(() => {
    let active = true;
    async function verify(showLoading = false) {
      if (showLoading) setState("loading");
      try {
        const recoveryHash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const recoveryQuery = new URLSearchParams(window.location.search);
        const hasRecoveryCallback =
          recoveryHash.get("type") === "recovery" ||
          recoveryQuery.get("flow") === "recovery" ||
          (window.location.pathname === "/reset-password" && recoveryQuery.has("code")) ||
          (recoveryQuery.has("token_hash") && recoveryQuery.get("type") === "recovery");
        if (sessionStorage.getItem("dental-world-password-recovery") === "true" || hasRecoveryCallback) {
          setState("recovery");
          return;
        }
      } catch { /* continue with server-side auth verification */ }
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !auth.user) { setState("denied"); return; }

      const [applicationResult, profileResult, dentistResult] = await Promise.all([
        supabase.from("dentist_applications").select("id,status").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("profiles").select("role,is_suspended,suspended_reason,suspended_until").eq("id", auth.user.id).maybeSingle(),
        requiredRole === "dentist"
          ? supabase.from("dentists").select("id,is_approved").eq("user_id", auth.user.id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (!active) return;
      if (applicationResult.error || profileResult.error || dentistResult.error) { setState("error"); return; }
      const application = applicationResult.data;
      const role = profileResult.data?.role || "patient";
      const profile = profileResult.data;
      if (profile?.is_suspended && (!profile.suspended_until || new Date(profile.suspended_until).getTime() > Date.now())) {
        setState("suspended"); return;
      }

      // Pending/rejected applications must never enter the dentist dashboard.
      if (application && ["pending", "rejected"].includes(application.status)) { setState("pending"); return; }

      if (requiredRole === "dentist") {
        if (role !== "dentist") {
          setState(role === "admin" ? "wrong-role-admin" : "wrong-role-patient"); return;
        }
        // A dentist role alone is not proof of approval. Rejected applications may
        // be purged after review, so require a real, approved dentist record too.
        if (!dentistResult.data?.is_approved) { setState("pending"); return; }
      }
      if (requiredRole === "patient" && role !== "patient") {
        setState(role === "admin" ? "wrong-role-admin" : "wrong-role-dentist"); return;
      }
      setState("allowed");
    }
    void verify(true);
    let profileChannel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      const currentId = data.user?.id;
      if (!active || !currentId) return;
      profileChannel = supabase.channel("protected-account-status-" + currentId)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: "id=eq." + currentId }, () => { void verify(false); })
        .on("postgres_changes", { event: "*", schema: "public", table: "dentist_applications", filter: "user_id=eq." + currentId }, () => { void verify(false); })
        .on("postgres_changes", { event: "*", schema: "public", table: "dentists", filter: "user_id=eq." + currentId }, () => { void verify(false); })
        .subscribe();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { if (active) setState("denied"); }
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") void verify(false);
    });
    return () => { active = false; subscription.unsubscribe(); if (profileChannel) void supabase.removeChannel(profileChannel); };
  }, [requiredRole]);

  if (state === "loading") return <div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ التحقق من صلاحية الدخول...</div>;
  if (state === "suspended") return <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 p-5"><section className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-sm"><div className="text-4xl">⛔</div><h1 className="mt-3 text-xl font-black text-slate-900">الحساب موقوف مؤقتاً أو حتى مراجعة الإدارة</h1><p className="mt-3 text-sm leading-7 text-slate-600">تم تقييد الوصول إلى خدمات Dental World. إذا كنت ترى أن هذا القرار غير صحيح، تواصل مع إدارة المنصة لطلب المراجعة.</p><button type="button" onClick={async()=>{await supabase.auth.signOut();window.location.assign("/login");}} className="mt-5 rounded-xl bg-teal-800 px-6 py-3 font-bold text-white">تسجيل الخروج</button></section></main>;
  if (state === "recovery") return <Navigate to="/reset-password" replace />;
  if (state === "denied") return <Navigate to="/login" replace />;
  if (state === "pending") return <Navigate to="/dentist/status" replace />;
  if (state === "wrong-role-dentist") return <Navigate to="/dentist/schedule" replace />;
  if (state === "wrong-role-patient") return <Navigate to="/appointments" replace />;
  if (state === "wrong-role-admin") return <Navigate to="/admin" replace />;
  if (state === "error") return <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 p-5"><section className="w-full max-w-md rounded-2xl border bg-white p-6 text-center shadow-sm"><p className="font-bold text-rose-700">تعذر التحقق من صلاحية الدخول بأمان.</p><p className="mt-2 text-sm text-slate-500">يرجى تحديث الصفحة والمحاولة مجدداً.</p><button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-teal-700 px-6 py-3 font-bold text-white">إعادة المحاولة</button></section></main>;
  return <>{children}</>;
}
