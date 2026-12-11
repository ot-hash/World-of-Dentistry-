import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

type AccessState = "loading" | "allowed" | "denied" | "pending" | "error" | "wrong-role-patient" | "wrong-role-dentist" | "wrong-role-admin";
type ProtectedRouteProps = { children: ReactNode; requiredRole?: "patient" | "dentist" };

export default function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const [state, setState] = useState<AccessState>("loading");

  useEffect(() => {
    let active = true;
    async function verify(showLoading = false) {
      if (showLoading) setState("loading");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !auth.user) { setState("denied"); return; }

      const [applicationResult, profileResult] = await Promise.all([
        supabase.from("dentist_applications").select("id,status").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle(),
      ]);
      if (!active) return;
      if (applicationResult.error || profileResult.error) { setState("error"); return; }
      const application = applicationResult.data;
      const role = profileResult.data?.role || "patient";
      if (application && ["pending", "rejected"].includes(application.status)) { setState("pending"); return; }

      if (requiredRole === "dentist" && role !== "dentist") {
        setState(role === "admin" ? "wrong-role-admin" : "wrong-role-patient"); return;
      }
      if (requiredRole === "patient" && role !== "patient") {
        setState(role === "admin" ? "wrong-role-admin" : "wrong-role-dentist"); return;
      }
      setState("allowed");
    }
    void verify(true);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { if (active) setState("denied"); }
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") void verify(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [requiredRole]);

  if (state === "loading") return <div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ التحقق من صلاحية الدخول...</div>;
  if (state === "denied") return <Navigate to="/login" replace />;
  if (state === "pending") return <Navigate to="/dentist/status" replace />;
  if (state === "wrong-role-dentist") return <Navigate to="/dentist/schedule" replace />;
  if (state === "wrong-role-patient") return <Navigate to="/appointments" replace />;
  if (state === "wrong-role-admin") return <Navigate to="/admin" replace />;
  if (state === "error") return <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 p-5"><section className="w-full max-w-md rounded-2xl border bg-white p-6 text-center shadow-sm"><p className="font-bold text-rose-700">تعذر التحقق من صلاحية الدخول بأمان.</p><p className="mt-2 text-sm text-slate-500">يرجى تحديث الصفحة والمحاولة مجدداً.</p><button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-teal-700 px-6 py-3 font-bold text-white">إعادة المحاولة</button></section></main>;
  return <>{children}</>;
}
