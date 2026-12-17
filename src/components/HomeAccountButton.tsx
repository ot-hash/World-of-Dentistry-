import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { LogIn } from "lucide-react";

export default function HomeAccountButton() {
  const [destination, setDestination] = useState("/login");
  const [label, setLabel] = useState("تسجيل الدخول");
  useEffect(() => {
    let active = true;
    async function updateAccount(userId: string | null) {
      if (!userId) {
        if (active) { setDestination("/login"); setLabel("تسجيل الدخول"); }
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
      if (!active) return;
      if (profile?.role === "admin") { setDestination("/admin"); setLabel("لوحة الإدارة"); return; }

      // A dentist's role takes precedence over clinic ownership: returning home
      // must never make a dentist appear or behave like a patient.
      if (profile?.role === "dentist") {
        const { data: dentist } = await supabase.from("dentists").select("id").eq("user_id", userId).eq("is_approved", true).maybeSingle();
        if (!active) return;
        setDestination("/dentist/schedule");
        setLabel(dentist ? "لوحة الطبيب" : "حساب الطبيب");
        return;
      }

      const { data: ownedClinic } = await supabase.from("clinics").select("id").eq("owner_user_id", userId).limit(1).maybeSingle();
      if (!active) return;
      if (ownedClinic) { setDestination("/clinic-portal"); setLabel("بوابة العيادة"); return; }

      const { data: pendingApplication } = await supabase.from("dentist_applications").select("id").eq("user_id", userId).in("status", ["pending", "rejected"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (pendingApplication) { setDestination("/dentist/status"); setLabel("حالة طلب الطبيب"); }
      else { setDestination("/appointments"); setLabel("حجوزاتي"); }
    }
    supabase.auth.getSession().then(({ data }) => updateAccount(data.session?.user.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { void updateAccount(session?.user.id ?? null); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  return <Link to={destination} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 font-bold text-white transition hover:bg-teal-800"><LogIn size={17}/><span>{label}</span></Link>;
}
