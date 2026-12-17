import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { CalendarDays, Clock3, CheckCircle2 } from "lucide-react";

type Clinic = { id: string; name: string; city: string; description: string; image_url: string | null };
type Dentist = { id: string; full_name: string; specialty: string; bio: string; image_url: string | null };
type Schedule = { id: string; dentist_id: string; day_of_week: number; start_date: string; end_date: string; start_time: string; end_time: string; slot_duration_minutes: number; is_active: boolean };
type Slot = { time: string; available: boolean };
const days = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const timeToMinutes = (value: string) => { const [h, m] = value.slice(0, 5).split(":").map(Number); return h * 60 + m; };
const minutesToTime = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const todayString = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const formatArabicDate = (value: string) => { const d = new Date(value + "T12:00:00"); return `${days[d.getDay()]}، ${d.toLocaleDateString("ar-LY", { year: "numeric", month: "long", day: "numeric" })}`; };
const formatArabicTime = (value: string) => { const [hour, minute] = value.slice(0, 5).split(":").map(Number); return new Date(2000, 0, 1, hour, minute).toLocaleTimeString("ar-LY", { hour: "numeric", minute: "2-digit" }); };

export default function ClinicDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookingDentist, setBookingDentist] = useState<string | null>(null);
  const [date, setDate] = useState(todayString());
  const [weekOffset, setWeekOffset] = useState(0);
  const [allSchedules, setAllSchedules] = useState<Schedule[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [bookedTimes, setBookedTimes] = useState<string[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedTime, setSelectedTime] = useState("");
  const [notes, setNotes] = useState("");
  const [booking, setBooking] = useState(false);
  const [bookingMessage, setBookingMessage] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [ownDentistId, setOwnDentistId] = useState<string | null>(null);
  const [isDentistAccount, setIsDentistAccount] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOwnDentist() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const [profileResult, dentistResult] = await Promise.all([
        supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle(),
        supabase.from("dentists").select("id").eq("user_id", auth.user.id).eq("is_approved", true).maybeSingle(),
      ]);
      if (active) {
        setIsDentistAccount(profileResult.data?.role === "dentist");
        setOwnDentistId(dentistResult.data?.id || null);
      }
    }
    void loadOwnDentist();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    async function loadClinic() {
      if (!id) { setError("رابط العيادة غير صحيح"); setLoading(false); return; }
      const [clinicResult, dentistResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,description,image_url").eq("id", id).eq("is_active", true).maybeSingle(),
        supabase.from("dentists").select("id,full_name,specialty,bio,image_url").eq("clinic_id", id).eq("is_approved", true).eq("is_active", true),
      ]);
      if (clinicResult.error || dentistResult.error) setError("تعذر تحميل معلومات العيادة. حاول مرة أخرى.");
      else if (!clinicResult.data) setError("العيادة غير موجودة أو غير متاحة حالياً.");
      else { setClinic(clinicResult.data as Clinic); setDentists((dentistResult.data || []) as Dentist[]); }
      setLoading(false);
    }
    void loadClinic();
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    async function loadDentistWorkingDays() {
      if (!bookingDentist) { setAllSchedules([]); setSchedules([]); setBookedTimes([]); return; }
      setSlotsLoading(true); setBookingError(""); setBookingMessage(""); setSelectedTime(""); setAllSchedules([]); setSchedules([]); setBookedTimes([]);
      const { data, error: scheduleError } = await supabase.from("dentist_working_hours")
        .select("id,dentist_id,day_of_week,start_date,end_date,start_time,end_time,slot_duration_minutes,is_active")
        .eq("dentist_id", bookingDentist).eq("is_active", true).order("day_of_week").order("start_time");
      if (cancelled) return;
      if (scheduleError) { setBookingError("تعذر تحميل جدول عمل الطبيب: " + scheduleError.message); setAllSchedules([]); }
      else {
        const rows = (data || []) as Schedule[];
        setAllSchedules(rows);
        const firstDate = Array.from({ length: 365 }, (_, index) => {
          const day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() + index); return day;
        }).find(day => {
          const value = day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-" + String(day.getDate()).padStart(2, "0");
          return rows.some(item => item.day_of_week === day.getDay() && value >= item.start_date && value <= item.end_date);
        });
        if (firstDate) {
          const y = firstDate.getFullYear(); const m = String(firstDate.getMonth() + 1).padStart(2, "0"); const d = String(firstDate.getDate()).padStart(2, "0");
          const today = new Date(); today.setHours(12, 0, 0, 0);
          const daysAhead = Math.max(0, Math.floor((firstDate.getTime() - today.getTime()) / 86400000));
          setWeekOffset(Math.floor(daysAhead / 7));
          setDate(y + "-" + m + "-" + d);
        } else {
          setWeekOffset(0);
        }
      }
      setSlotsLoading(false);
    }
    void loadDentistWorkingDays();
    return () => { cancelled = true; };
  }, [bookingDentist]);

  useEffect(() => {
    let cancelled = false;
    async function loadSelectedDaySlots() {
      if (!bookingDentist || !date || !allSchedules.length) { setSchedules([]); setBookedTimes([]); return; }
      const weekday = new Date(date + "T12:00:00").getDay();
      const daySchedules = allSchedules.filter(item => item.day_of_week === weekday && date >= item.start_date && date <= item.end_date);
      setSchedules(daySchedules); setSelectedTime(""); setBookingError("");
      if (!daySchedules.length) { setBookedTimes([]); setSlotsLoading(false); return; }
      setSlotsLoading(true);
      const { data, error: bookedError } = await supabase.rpc("get_dentist_booked_slots", { p_dentist_id: bookingDentist, p_date: date });
      if (cancelled) return;
      if (bookedError) setBookingError("تعذر التحقق من المواعيد المحجوزة: " + bookedError.message);
      setBookedTimes((data || []).map((item: { appointment_time: string }) => item.appointment_time.slice(0, 5)));
      setSlotsLoading(false);
    }
    void loadSelectedDaySlots();
    return () => { cancelled = true; };
  }, [bookingDentist, date, allSchedules]);

  const workingDates = useMemo(() => {
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const firstDay = new Date(today); firstDay.setDate(today.getDate() + weekOffset * 7);
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(firstDay); day.setDate(firstDay.getDate() + index);
      const y = day.getFullYear(); const m = String(day.getMonth() + 1).padStart(2, "0"); const d = String(day.getDate()).padStart(2, "0");
      const value = y + "-" + m + "-" + d;
      if (!allSchedules.some(item => item.day_of_week === day.getDay() && value >= item.start_date && value <= item.end_date)) return null;
      return { value, label: formatArabicDate(value), weekday: days[day.getDay()], dayNumber: day.getDate() };
    }).filter((item): item is { value: string; label: string; weekday: string; dayNumber: number } => item !== null);
  }, [allSchedules, weekOffset]);

  const slots = useMemo<Slot[]>(() => {
    const occupied = new Set(bookedTimes);
    const now = new Date();
    return schedules.flatMap((schedule) => {
      const start = timeToMinutes(schedule.start_time);
      const end = timeToMinutes(schedule.end_time);
      const duration = Math.max(10, schedule.slot_duration_minutes || 30);
      const result: Slot[] = [];
      for (let value = start; value + duration <= end; value += duration) {
        const time = minutesToTime(value);
        const slotDate = new Date(date + "T" + time + ":00");
        const isFuture = slotDate.getTime() > now.getTime();
        result.push({ time, available: !occupied.has(time) && isFuture });
      }
      return result;
    });
  }, [schedules, bookedTimes, date]);

  async function submitBooking(event: FormEvent) {
    event.preventDefault(); setBookingError(""); setBookingMessage("");
    if (isDentistAccount) { setBookingError("حساب الطبيب مخصص لإدارة العيادة واستقبال الحجوزات، ولا يمكن استخدامه لحجز موعد كمريض."); return; }
    if (!bookingDentist || !clinic || !selectedTime) { setBookingError("اختر الطبيب والموعد أولاً."); return; }
    if (ownDentistId && bookingDentist === ownDentistId) { setBookingError("لا يمكنك حجز موعد مع نفسك من حساب الطبيب."); return; }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      navigate("/login", { state: { from: `/clinic/${clinic.id}` } });
      return;
    }
    setBooking(true);
    const { error: insertError } = await supabase.from("appointments").insert({
      patient_id: authData.user.id, dentist_id: bookingDentist, clinic_id: clinic.id,
      appointment_date: date, appointment_time: selectedTime, status: "pending", notes: notes.trim() || null,
    });
    if (insertError) {
      const reason = insertError.message.toLowerCase();
      if (reason.includes("duplicate")) setBookingError("هذا الموعد تم حجزه للتو. اختر موعداً آخر.");
      else if (reason.includes("outside the dentist working schedule")) setBookingError("الوقت المختار خارج ساعات عمل الطبيب. يرجى اختيار وقت متاح من الجدول.");
      else if (reason.includes("must be in the future")) setBookingError("لا يمكن حجز موعد في وقت مضى. اختر تاريخاً ووقتاً قادمين.");
      else if (reason.includes("dentists cannot book appointments with themselves")) setBookingError("لا يمكنك حجز موعد مع نفسك من حساب الطبيب.");
      else if (reason.includes("dentist accounts cannot book appointments as patients")) setBookingError("حساب الطبيب مخصص لإدارة العيادة واستقبال الحجوزات، ولا يمكن استخدامه لحجز موعد كمريض.");
      else if (reason.includes("not available for booking")) setBookingError("الطبيب أو العيادة غير متاحين للحجز حالياً.");
      else setBookingError("تعذر إرسال طلب الحجز: " + insertError.message);
    }
    else {
      setBookingMessage("تم إرسال طلب الحجز بنجاح! سيصلك إشعار عند تحديث حالة الموعد.");
      setSelectedTime(""); setNotes("");
      const { data } = await supabase.rpc("get_dentist_booked_slots", { p_dentist_id: bookingDentist, p_date: date });
      setBookedTimes((data || []).map((item: { appointment_time: string }) => item.appointment_time.slice(0, 5)));
    }
    setBooking(false);
  }

  if (loading) return <div dir="rtl" className="min-h-screen flex items-center justify-center text-slate-500">جاري تحميل معلومات العيادة...</div>;
  if (error || !clinic) return <main dir="rtl" className="min-h-screen bg-slate-50 p-6"><div className="max-w-3xl mx-auto bg-white rounded-2xl p-8 text-center"><p className="text-red-600 mb-5">{error || "تعذر العثور على العيادة"}</p><Link to="/" className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 font-bold text-white"><span aria-hidden="true">←</span> الرجوع للرئيسية</Link></div></main>;

  return (
    <main dir="rtl" className="min-h-screen bg-[#f4f8f8] text-slate-800 clinic-details-page">
      <header className="bg-white/90 backdrop-blur border-b sticky top-0 z-20"><div className="max-w-6xl mx-auto px-5 py-4 flex justify-between items-center"><Link to="/" className="font-black text-teal-800 text-xl">🦷 Dental World</Link><Link to="/appointments" className="text-sm text-teal-700 font-bold">لوحة المريض</Link></div></header>
      <div className="max-w-6xl mx-auto px-4 py-8 sm:px-6">
        <section className="overflow-hidden rounded-[2rem] border bg-white shadow-sm">
          {clinic.image_url ? <img src={clinic.image_url} alt={clinic.name} className="w-full h-64 md:h-96 object-cover" /> : <div className="h-56 md:h-72 bg-gradient-to-br from-teal-100 to-cyan-50 flex items-center justify-center text-8xl">🏥</div>}
          <div className="p-6 md:p-9"><p className="text-teal-700 font-bold mb-2">📍 {clinic.city}</p><h1 className="text-3xl md:text-4xl font-black mb-5">{clinic.name}</h1><p className="mb-3 text-sm font-bold text-teal-700">يتم إظهار عنوان العيادة وبيانات الوصول بعد تأكيد الحجز عبر Dental World.</p>{clinic.description && <p className="text-slate-600 leading-8">{clinic.description}</p>}</div>
        </section>
        <section className="mt-10">
          <div className="mb-6"><p className="text-sm font-extrabold text-teal-700">فريقنا الطبي</p><h2 className="text-2xl md:text-3xl font-black mt-1">اختر طبيبك واحجز موعدك</h2><p className="text-slate-500 mt-2">تعرف على الأطباء المعتمدين واختر الموعد المناسب حسب جدول العمل المتاح.</p></div>
          {isDentistAccount && <div role="status" className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-900">حساب الطبيب مخصص لإدارة العيادة واستقبال حجوزات المرضى، لذلك لا يمكن استخدامه لحجز موعد بصفة مريض. يمكنك تسجيل الخروج واستخدام حساب مريض مستقل للحجز.</div>}
          {dentists.length === 0 ? <div className="bg-white border rounded-2xl p-8 text-center text-slate-500">لا يوجد أطباء معتمدون مسجلون في هذه العيادة حالياً.</div> : <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">{dentists.map((dentist) => <article key={dentist.id} className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
            <div className="flex gap-4 items-center">{dentist.image_url ? <img src={dentist.image_url} alt={dentist.full_name} className="w-20 h-20 rounded-2xl object-cover" /> : <div className="w-20 h-20 rounded-2xl bg-teal-50 flex items-center justify-center text-4xl">👨‍⚕️</div>}<div className="min-w-0"><h3 className="font-black text-lg">{dentist.full_name}</h3><p className="text-teal-700 font-semibold mt-1">{dentist.specialty || "طبيب أسنان"}</p></div></div>
            {dentist.bio && <p className="text-sm text-slate-500 mt-4 leading-7">{dentist.bio}</p>}
            <button disabled={isDentistAccount || (!!ownDentistId && ownDentistId === dentist.id)} onClick={() => { setBookingDentist(bookingDentist === dentist.id ? null : dentist.id); setBookingMessage(""); setBookingError(""); }} className="w-full mt-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white py-3 font-extrabold shadow-sm disabled:cursor-not-allowed disabled:bg-slate-300">{isDentistAccount ? "الحجز متاح لحسابات المرضى فقط" : ownDentistId === dentist.id ? "هذه عيادتك — الحجز الذاتي غير متاح" : bookingDentist === dentist.id ? "إغلاق الحجز" : "احجز موعدك مع الطبيب"}</button>
            {bookingDentist === dentist.id && !isDentistAccount && ownDentistId !== dentist.id && <form onSubmit={(event) => void submitBooking(event)} className="mt-5 border-t pt-5 space-y-4">
              <div className="rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 to-cyan-50 p-4">
                <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-teal-700 shadow-sm"><CalendarDays size={18}/></span><div><p className="text-xs font-extrabold text-teal-700">أيام عمل الطبيب المتاحة</p><p className="mt-1 text-base font-black text-teal-950">{formatArabicDate(date)}</p></div></div>
                {slotsLoading && !allSchedules.length ? <p className="mt-4 text-sm text-slate-500">جاري تحميل جدول عمل الطبيب...</p> : allSchedules.length === 0 ? <p className="mt-4 text-sm text-amber-800">لم يضف الطبيب أيام عمل للحجز حتى الآن.</p> : <>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <button type="button" disabled={weekOffset === 0} onClick={() => setWeekOffset(value => Math.max(0, value - 1))} className="rounded-lg border border-teal-100 bg-white px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-30">الأسبوع السابق</button>
                    <span className="text-xs font-extrabold text-teal-900">مواعيد الأيام السبعة القادمة</span>
                    <button type="button" disabled={weekOffset >= 51} onClick={() => setWeekOffset(value => Math.min(51, value + 1))} className="rounded-lg border border-teal-100 bg-white px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-30">الأسبوع التالي</button>
                  </div>
                  {workingDates.length === 0 ? <p className="mt-3 rounded-xl bg-white/80 p-3 text-center text-xs text-slate-500">لا توجد أيام دوام للطبيب خلال هذه الأيام السبعة.</p> : <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {workingDates.map(day => <button key={day.value} type="button" onClick={() => setDate(day.value)} className={"rounded-xl border px-3 py-3 text-center transition " + (date === day.value ? "border-teal-700 bg-teal-700 text-white shadow-md" : "border-teal-100 bg-white text-teal-900 hover:border-teal-500 hover:bg-teal-50")}>
                      <span className="block text-xs font-bold">{day.weekday}</span><span className="mt-1 block text-lg font-black">{day.dayNumber}</span><span className={"mt-1 block text-[10px] " + (date === day.value ? "text-teal-100" : "text-slate-500")}>{day.label.split("،").slice(1).join("،").trim()}</span>
                    </button>)}
                  </div>}
                </>}
                <p className="mt-3 text-xs leading-5 text-teal-800">نعرض أيام الدوام الفعلية فقط ضمن الأيام السبعة القادمة. انتقل للأسبوع التالي عند الحاجة، وستظهر ساعات اليوم بعد اختياره.</p>
              </div>
              {slotsLoading ? <p className="text-sm text-slate-500 py-4">جاري البحث عن الأوقات المتاحة...</p> : schedules.length === 0 ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">لا توجد ساعات عمل مسجلة لهذا الطبيب في اليوم المختار. جرّب يوماً آخر.</p> : slots.length === 0 ? <p className="text-sm text-slate-500">لا توجد مواعيد متاحة في هذا اليوم.</p> : <div><p className="text-sm font-bold mb-1">الأوقات المتاحة ليوم {days[new Date(date + "T12:00:00").getDay()]}</p><p className="text-xs text-slate-500 mb-3">{formatArabicDate(date)}</p><div className="grid grid-cols-3 sm:grid-cols-4 gap-2">{slots.map((slot) => <button type="button" key={slot.time} disabled={!slot.available} onClick={() => setSelectedTime(slot.time)} className={`rounded-xl border px-2 py-3 text-sm font-bold transition ${selectedTime === slot.time ? "border-teal-700 bg-teal-700 text-white" : slot.available ? "border-teal-100 bg-teal-50 text-teal-800 hover:border-teal-500" : "border-slate-100 bg-slate-100 text-slate-300 line-through cursor-not-allowed"}`}>{formatArabicTime(slot.time)}</button>)}</div></div>}
              <label className="block text-sm font-bold">ملاحظات للطبيب (اختياري)<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} placeholder="اكتب أي تفاصيل تساعد الطبيب..." className="mt-2 block w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-teal-600" /></label>
              {bookingError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{bookingError}</p>}{bookingMessage && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{bookingMessage}</p>}
              <button type="submit" disabled={booking || !selectedTime || slotsLoading} className="w-full rounded-xl bg-gradient-to-l from-teal-800 to-teal-600 py-3 font-extrabold text-white disabled:opacity-40">{booking ? "جارٍ إرسال طلبك..." : "تأكيد طلب الحجز"}</button>
              <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-600"><CheckCircle2 size={16} className="mt-1 shrink-0 text-teal-700"/>سيُرسل طلبك للطبيب للمراجعة، ولن يُعد الموعد مؤكداً إلا بعد موافقته. إذا حُجز الوقت في اللحظة نفسها من مريض آخر فسيُطلب منك اختيار وقت بديل.</p>
            </form>}
          </article>)}</div>}
        </section>
      </div>
      <footer className="bg-slate-900 text-slate-300 text-center py-8 mt-16">© {new Date().getFullYear()} Dental World – عالم طب الأسنان</footer>
    </main>
  );
}
