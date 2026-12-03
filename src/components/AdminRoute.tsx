import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function AdminRoute({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading"|"allowed"|"denied">("loading");
  useEffect(() => {
    let active = true;
    async function verify() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { if(active)setState("denied"); return; }
      const { data, error } = await supabase.from("profiles").select("role").eq("id",auth.user.id).maybeSingle();
      if(active)setState(!error && data?.role === "admin" ? "allowed" : "denied");
    }
    void verify();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { void verify(); });
    return () => { active=false; subscription.unsubscribe(); };
  }, []);
  if(state==="loading") return <div className="flex min-h-screen items-center justify-center text-slate-500">جارٍ التحقق من صلاحيات الإدارة...</div>;
  if(state==="denied") return <Navigate to="/login" replace />;
  return <>{children}</>;
}
