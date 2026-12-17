import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { MoreVertical } from "lucide-react";
import ThemeToggle from "./ThemeToggle";

export default function HomeAccountButton() {
  const [destination, setDestination] = useState("/login");
  const [label, setLabel] = useState("تسجيل الدخول");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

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

  return <div className="flex items-center gap-2"><Link to={destination} className="bg-teal-700 hover:bg-teal-800 text-white rounded-xl px-5 py-2 font-bold">{label}</Link><div className="relative" ref={menuRef}><button type="button" onClick={() => setMenuOpen(value => !value)} aria-label="خيارات العرض" aria-expanded={menuOpen} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"><MoreVertical size={20}/></button>{menuOpen && <div className="absolute left-0 top-12 z-[90] w-48 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"><ThemeToggle inMenu /></div>}</div></div>;
}
