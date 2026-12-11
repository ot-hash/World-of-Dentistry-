import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

type AccessState = "loading" | "allowed" | "denied" | "pending" | "error";

type ProtectedRouteProps = {
  children: ReactNode;
};

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const [state, setState] = useState<AccessState>("loading");

  useEffect(() => {
    let active = true;

    async function verify(showLoading = false) {
      if (showLoading) setState("loading");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !auth.user) {
        setState("denied");
        return;
      }

      const { data: application, error } = await supabase
        .from("dentist_applications")
        .select("id,status")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!active) return;
      if (error) {
        setState("error");
        return;
      }
      setState(application && ["pending", "rejected"].includes(application.status) ? "pending" : "allowed");
    }

    void verify(true);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      // Token refreshes are routine and must not restart route loading or
      // create a redirect loop for an already approved dentist.
      if (event === "SIGNED_OUT") {
        if (active) setState("denied");
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void verify(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (state === "loading") {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ التحقق من صلاحية الدخول...</div>;
  }
  if (state === "denied") return <Navigate to="/login" replace />;
  if (state === "pending") return <Navigate to="/dentist/status" replace />;
  if (state === "error") {
    return (
      <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
        <section className="w-full max-w-md rounded-2xl border bg-white p-6 text-center shadow-sm">
          <p className="font-bold text-rose-700">تعذر التحقق من حالة طلب الانضمام بأمان.</p>
          <p className="mt-2 text-sm text-slate-500">يرجى تحديث الصفحة والمحاولة مجدداً.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-teal-700 px-6 py-3 font-bold text-white">إعادة المحاولة</button>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
