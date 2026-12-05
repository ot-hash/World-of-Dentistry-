import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function HomeAccountButton() {
  const [destination, setDestination] = useState("/login");
  const [label, setLabel] = useState("تسجيل الدخول");

  useEffect(() => {
    let active = true;

    async function updateAccount(userId: string | null) {
      if (!userId) {
        if (active) {
          setDestination("/login");
          setLabel("تسجيل الدخول");
        }
        return;
      }

      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();

      if (!active) return;
      if (profile?.role === "admin") {
        setDestination("/admin");
        setLabel("لوحة الإدارة");
        return;
      }

      const { data: ownedClinic } = await supabase
        .from("clinics")
        .select("id")
        .eq("owner_user_id", userId)
        .limit(1)
        .maybeSingle();

      if (!active) return;
      if (ownedClinic) {
        setDestination("/clinic-portal");
        setLabel("بوابة العيادة");
        return;
      }

      const { data: dentist, error } = await supabase
        .from("dentists")
        .select("id")
        .eq("user_id", userId)
        .eq("is_approved", true)
        .maybeSingle();

      if (!active) return;

      if (!error && dentist) {
        setDestination("/dentist/schedule");
        setLabel("لوحة الطبيب");
        return;
      }

      const { data: pendingApplication } = await supabase.from("dentist_applications").select("id").eq("user_id", userId).eq("status", "pending").limit(1).maybeSingle();
      if (!active) return;
      if (pendingApplication) { setDestination("/"); setLabel("طلب الطبيب قيد المراجعة"); }
      else { setDestination("/appointments"); setLabel("حجوزاتي"); }
    }

    supabase.auth.getSession().then(({ data }) => {
      updateAccount(data.session?.user.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      updateAccount(session?.user.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <Link
      to={destination}
      className="bg-teal-700 hover:bg-teal-800 text-white rounded-xl px-5 py-2 font-bold"
    >
      {label}
    </Link>
  );
}
