import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

type Schedule = {
  id: string;
  dentist_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  is_active: boolean;
};

const days = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

export default function DentistSchedule() {
  const [dentistId, setDentistId] = useState("");
  const [dentistName, setDentistName] = useState("");
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [day, setDay] = useState("0");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [duration, setDuration] = useState("30");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");

    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      setError("تعذر التحقق من حساب الدخول.");
      setLoading(false);
      return;
    }

    const { data: dentist, error: dentistError } = await supabase
      .from("dentists")
      .select("id,full_name")
      .eq("user_id", authData.user.id)
      .eq("is_approved", true)
      .maybeSingle();

    if (dentistError || !dentist) {
      setError("هذا الحساب غير مرتبط بطبيب معتمد.");
      setLoading(false);
      return;
    }

    setDentistId(dentist.id);
    setDentistName(dentist.full_name);

    const { data, error: scheduleError } = await supabase
      .from("dentist_working_hours")
      .select("*")
      .eq("dentist_id", dentist.id)
      .order("day_of_week")
      .order("start_time");

    if (scheduleError) {
      setError("تعذر تحميل جدول العمل: " + scheduleError.message);
    } else {
      setSchedules((data || []) as Schedule[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  async function addSchedule() {
    setError("");
    setMessage("");

    if (!dentistId) return;

    if (start >= end) {
      setError("وقت نهاية الدوام يجب أن يكون بعد وقت البداية.");
      return;
    }

    const selectedDay = Number(day);

    const overlaps = schedules.some(
      (item) =>
        item.day_of_week === selectedDay &&
        start < item.end_time &&
        end > item.start_time
    );

    if (overlaps) {
      setError("يوجد تداخل مع فترة عمل أخرى في اليوم نفسه.");
      return;
    }

    setSaving(true);

    const { error: insertError } = await supabase
      .from("dentist_working_hours")
      .insert({
        dentist_id: dentistId,
        day_of_week: selectedDay,
        start_time: start,
        end_time: end,
        slot_duration_minutes: Number(duration),
        is_active: true,
      });

    if (insertError) {
      setError("تعذرت إضافة الفترة: " + insertError.message);
    } else {
      setMessage("تمت إضافة فترة العمل بنجاح.");
      await loadData();
    }

    setSaving(false);
  }

  async function deleteSchedule(id: string) {
    const confirmed = window.confirm(
      "هل تريد حذف فترة العمل هذه؟"
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    const { error: deleteError } = await supabase
      .from("dentist_working_hours")
      .delete()
      .eq("id", id)
      .eq("dentist_id", dentistId);

    if (deleteError) {
      setError("تعذر حذف الفترة: " + deleteError.message);
    } else {
      setMessage("تم حذف فترة العمل.");
      await loadData();
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 text-slate-800"
    >
      <header className="bg-white border-b">
        <div className="max-w-5xl mx-auto px-5 py-5 flex justify-between items-center">
          <Link to="/" className="text-xl font-extrabold text-teal-700">
            🦷 Dental World
          </Link>
          <Link to="/" className="text-sm text-slate-600 font-bold">
            الرئيسية
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-5 py-8">
        <section className="mb-8">
          <p className="text-teal-700 font-bold mb-2">
            لوحة تحكم الطبيب
          </p>
          <h1 className="text-3xl font-extrabold">
            إدارة أوقات العمل
          </h1>
          <p className="text-slate-500 mt-2">
            {dentistName || "جاري تحميل بيانات الطبيب..."}
          </p>
        </section>

        {loading && (
          <div className="bg-white rounded-2xl p-8 text-center">
            جاري تحميل بيانات الطبيب...
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-5 mb-6">
            {error}
          </div>
        )}

        {!loading && dentistId && (
          <>
            <section className="bg-white rounded-3xl border shadow-sm p-6 mb-8">
              <h2 className="text-xl font-extrabold mb-6">
                إضافة فترة عمل جديدة
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <label className="font-bold text-sm">
                  يوم العمل
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="block w-full mt-2 border rounded-xl p-3 bg-white"
                  >
                    {days.map((name, index) => (
                      <option key={index} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-bold text-sm">
                  مدة الموعد
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="block w-full mt-2 border rounded-xl p-3 bg-white"
                  >
                    <option value="30">30 دقيقة</option>
                    <option value="45">45 دقيقة</option>
                    <option value="60">60 دقيقة</option>
                  </select>
                </label>

                <label className="font-bold text-sm">
                  بداية الدوام
                  <input
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="block w-full mt-2 border rounded-xl p-3"
                  />
                </label>

                <label className="font-bold text-sm">
                  نهاية الدوام
                  <input
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="block w-full mt-2 border rounded-xl p-3"
                  />
                </label>
              </div>

              <button
                onClick={addSchedule}
                disabled={saving}
                className="w-full mt-6 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl py-3 font-bold"
              >
                {saving ? "جاري الحفظ..." : "إضافة فترة العمل"}
              </button>

              {message && (
                <p className="text-green-700 bg-green-50 rounded-xl p-3 mt-4">
                  {message}
                </p>
              )}
            </section>

            <section className="bg-white rounded-3xl border shadow-sm p-6">
              <h2 className="text-xl font-extrabold mb-5">
                جدول العمل الحالي
              </h2>

              {schedules.length === 0 ? (
                <p className="text-center text-slate-500 py-8">
                  لم تتم إضافة أوقات عمل حتى الآن.
                </p>
              ) : (
                <div className="space-y-3">
                  {schedules.map((item) => (
                    <article
                      key={item.id}
                      className="border rounded-2xl p-4 flex flex-wrap justify-between items-center gap-4"
                    >
                      <div>
                        <h3 className="font-extrabold">
                          {days[item.day_of_week]}
                        </h3>
                        <p className="text-sm text-slate-600 mt-1">
                          {item.start_time.slice(0, 5)} –{" "}
                          {item.end_time.slice(0, 5)}
                        </p>
                        <p className="text-sm text-teal-700 mt-1">
                          مدة الموعد: {item.slot_duration_minutes} دقيقة
                        </p>
                      </div>

                      <button
                        onClick={() => deleteSchedule(item.id)}
                        className="text-red-600 border border-red-200 rounded-xl px-4 py-2 font-bold"
                      >
                        حذف الفترة
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
      }
