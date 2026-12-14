import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
const Login = lazy(() => import("./pages/Login"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ClinicDetails = lazy(() => import("./pages/ClinicDetails"));
const DentistSchedule = lazy(() => import("./pages/DentistSchedule"));
const PatientDashboard = lazy(() => import("./pages/PatientDashboard"));
import ProtectedRoute from "./components/ProtectedRoute";
import HomeAccountButton from "./components/HomeAccountButton";
import SessionManager from "./components/SessionManager";
import AdminRoute from "./components/AdminRoute";
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
import ThemeToggle from "./components/ThemeToggle";
const AppointmentChat = lazy(() => import("./pages/AppointmentChat"));
import NotificationSound from "./components/NotificationSound";
import PushNotificationManager from "./components/PushNotificationManager";
const ClinicPortal = lazy(() => import("./pages/ClinicPortal"));
const DentistRegistration = lazy(() => import("./pages/DentistRegistration"));
const DentistApplicationStatus = lazy(() => import("./pages/DentistApplicationStatus"));
const TermsOfUse = lazy(() => import("./pages/LegalPages").then(module => ({ default: module.TermsOfUse })));
const PrivacyPolicy = lazy(() => import("./pages/LegalPages").then(module => ({ default: module.PrivacyPolicy })));
import { supabase } from "./lib/supabase";
import { Activity, ArrowLeft, Baby, BadgeCheck, Building2, CalendarCheck, HeartPulse, Scan, Search, ShieldCheck, Smile, Sparkles, Stethoscope, MessageCircle } from "lucide-react";

type Clinic = {
  id: string;
  name: string;
  city: string;
  address: string;
  description: string;
  phone: string;
  image_url: string | null;
  is_active: boolean;
};

type DentistApplicationStatus = { full_name: string; contact_email: string; status: string };

type Dentist = {
  id: string;
  clinic_id: string;
  full_name: string;
  specialty: string;
  bio: string;
  image_url: string | null;
  is_approved: boolean;
  is_active: boolean;
};

const specialtyCategories = [
  "طبيب أسنان عام",
  "علاج العصب",
  "جراحة الفم والأسنان",
  "أمراض اللثة",
  "تقويم الأسنان",
  "تركيبات وتجميل الأسنان",
  "زراعة الأسنان",
  "طب أسنان الأطفال",
  "طب الفم",
  "تخصص آخر",
];

function specialtyGroup(value: string | null | undefined) {
  const s = (value || "").trim().toLowerCase();
  if (!s || s.includes("عام") || s.includes("general")) return "طبيب أسنان عام";
  if (s.includes("عصب") || s.includes("جذر") || s.includes("endodont")) return "علاج العصب";
  if (s.includes("جراح") || s.includes("surg")) return "جراحة الفم والأسنان";
  if (s.includes("لث") || s.includes("periodont")) return "أمراض اللثة";
  if (s.includes("تقويم") || s.includes("orthodont")) return "تقويم الأسنان";
  if (s.includes("تركيب") || s.includes("تجميل") || s.includes("prostho") || s.includes("cosmetic")) return "تركيبات وتجميل الأسنان";
  if (s.includes("زرع") || s.includes("زراع") || s.includes("implant")) return "زراعة الأسنان";
  if (s.includes("أطفال") || s.includes("اطفال") || s.includes("pediatric")) return "طب أسنان الأطفال";
  if (s.includes("فم") || s.includes("oral")) return "طب الفم";
  return "تخصص آخر";
}

function Home() {
  const location = useLocation();
  const registrationNotice = (location.state as { registrationNotice?: string } | null)?.registrationNotice;
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [doctorOrder, setDoctorOrder] = useState<"asc" | "desc">("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [myDentistApplication, setMyDentistApplication] = useState<DentistApplicationStatus | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMyApplication(userId: string | null) {
      if (!userId) { if (active) setMyDentistApplication(null); return; }
      const { data } = await supabase.from("dentist_applications").select("full_name,contact_email,status").eq("user_id", userId).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (active) setMyDentistApplication(data as DentistApplicationStatus | null);
    }
    supabase.auth.getSession().then(({ data }) => loadMyApplication(data.session?.user.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { void loadMyApplication(session?.user.id ?? null); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setError("");
      const [clinicResult, dentistResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,address,description,image_url,is_active"),
        supabase.from("dentists").select("id,clinic_id,full_name,specialty,bio,image_url,is_approved,is_active").eq("is_approved", true).eq("is_active", true),
      ]);
      if (!active) return;
      if (clinicResult.error || dentistResult.error) {
        setError(clinicResult.error?.message || dentistResult.error?.message || "تعذر تحميل البيانات");
      } else {
        setClinics((clinicResult.data || []) as Clinic[]);
        setDentists((dentistResult.data || []) as Dentist[]);
      }
      setLoading(false);
    }
    void loadData();
    return () => { active = false; };
  }, []);


  // Keep the public directory synchronized when an administrator approves a dentist
  // or changes a clinic's visibility while patients already have the home page open.
  useEffect(() => {
    let active = true;
    const refreshDirectory = async () => {
      const [clinicResult, dentistResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,address,description,image_url,is_active"),
        supabase.from("dentists").select("id,clinic_id,full_name,specialty,bio,image_url,is_approved,is_active").eq("is_approved", true).eq("is_active", true),
      ]);
      if (!active || clinicResult.error || dentistResult.error) return;
      setClinics((clinicResult.data || []) as Clinic[]);
      setDentists((dentistResult.data || []) as Dentist[]);
    };
    const channel = supabase.channel("public-dentist-directory")
      .on("postgres_changes", { event: "*", schema: "public", table: "dentists" }, () => { void refreshDirectory(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "clinics" }, () => { void refreshDirectory(); })
      .subscribe();
    const onFocus = () => { void refreshDirectory(); };
    const onVisibility = () => { if (document.visibilityState === "visible") void refreshDirectory(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      void supabase.removeChannel(channel);
    };
  }, []);

  const activeClinics = useMemo(() => clinics.filter(c => c.is_active), [clinics]);
  const availableDentists = useMemo(() => dentists.filter(d => !!d.clinic_id), [dentists]);
  const cities = useMemo(() => [...new Set(activeClinics.map(c => c.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar")), [activeClinics]);
  const filteredDentists = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("ar");
    return availableDentists.filter(d => {
      const clinic = activeClinics.find(c => c.id === d.clinic_id);
      const matchesSearch = !q || [d.full_name,d.specialty,clinic?.name,clinic?.city].some(v => (v||"").toLocaleLowerCase("ar").includes(q));
      const matchesCity = !city || clinic?.city === city;
      const matchesSpecialty = !specialty || specialtyGroup(d.specialty) === specialty;
      return matchesSearch && matchesCity && matchesSpecialty;
    }).sort((a,b) => {
      const n = a.full_name.localeCompare(b.full_name,"ar");
      return doctorOrder === "asc" ? n : -n;
    });
  }, [availableDentists,activeClinics,search,city,specialty,doctorOrder]);

  const filteredClinics = useMemo(() => activeClinics.filter(clinic => {
    const q = search.trim().toLocaleLowerCase("ar");
    const clinicDentists = availableDentists.filter(d => d.clinic_id === clinic.id);
    const matchesSearch = !q || [clinic.name,clinic.city,clinic.address,...clinicDentists.map(d=>d.full_name)].some(v=>(v||"").toLocaleLowerCase("ar").includes(q));
    const matchesCity = !city || clinic.city === city;
    const matchesSpecialty = !specialty || clinicDentists.some(d => specialtyGroup(d.specialty) === specialty);
    return matchesSearch && matchesCity && matchesSpecialty;
  }), [activeClinics,availableDentists,search,city,specialty]);

  return (
    <div dir="rtl" className="min-h-screen text-slate-800 home-shell">
      {registrationNotice && <div role="status" className="mx-auto mt-4 max-w-7xl rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-bold leading-7 text-emerald-800">{registrationNotice}</div>}
      <header className="sticky top-0 z-30 border-b border-white/60 bg-white/90 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-cyan-500 text-3xl text-white shadow-lg">🦷</span>
            <span><b className="block text-lg font-black tracking-tight text-teal-800">Dental World</b><small className="text-xs font-semibold text-slate-500">عالم طب الأسنان · ليبيا</small></span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-bold text-slate-600 lg:flex">
            <a href="#doctor-directory" className="transition hover:text-teal-700">الأطباء</a>
            <a href="#clinic-search" className="transition hover:text-teal-700">العيادات</a>
            <a href="#features" className="transition hover:text-teal-700">مميزاتنا</a>
            <a href="#how-it-works" className="transition hover:text-teal-700">كيف تعمل المنصة؟</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/register-dentist" className="hidden rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-extrabold text-teal-800 transition hover:bg-teal-100 sm:inline-flex">انضم كطبيب</Link>
            <HomeAccountButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        {myDentistApplication && <section role="status" className="mb-7 rounded-2xl border-2 border-amber-200 bg-amber-50 p-5 shadow-sm sm:p-6"><div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-2xl">⏳</span><div className="min-w-0"><p className="text-base font-black text-amber-900">طلب انضمام الطبيب قيد المراجعة</p><p className="mt-1 text-sm leading-6 text-amber-900">أهلاً د. {myDentistApplication.full_name}، استلمنا طلبك بنجاح، وفريق الإدارة يراجعه حالياً. ستتغير حالة حسابك إلى طبيب بعد الاعتماد.</p><p className="mt-2 break-all text-sm font-bold text-amber-950" dir="ltr">{myDentistApplication.contact_email}</p><span className="mt-3 inline-flex rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-black text-amber-800">الحالة: قيد المعالجة</span></div></div></section>}
        <section className="relative mb-10 overflow-hidden rounded-[2rem] bg-[#062f35] text-white shadow-2xl shadow-teal-950/15">
          <div className="absolute inset-0 bg-cover bg-center opacity-25 mix-blend-screen" style={{backgroundImage:"url('https://images.unsplash.com/photo-1606811971618-4486d14f3f99?auto=format&fit=crop&w=1800&q=85')"}}/>
          <div className="absolute inset-0 opacity-30" style={{backgroundImage:"radial-gradient(circle at 15% 20%,#5eead4 0,transparent 28%),radial-gradient(circle at 90% 80%,#38bdf8 0,transparent 30%),linear-gradient(90deg,rgba(3,35,39,.88),rgba(3,48,52,.62))"}}/>
          <div aria-hidden="true" className="pointer-events-none absolute -left-10 bottom-0 select-none text-[17rem] font-black leading-none text-white/[0.045]">✦</div>
          <div className="relative z-10 grid items-center gap-8 px-6 py-10 sm:px-10 lg:grid-cols-[1.1fr_.9fr] lg:px-14 lg:py-14">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-teal-200/25 bg-white/10 px-4 py-2 text-xs font-extrabold text-teal-100"><BadgeCheck size={16}/> منصة الرعاية السنية الرقمية في ليبيا</span>
              <h1 className="mt-6 text-4xl font-black leading-[1.35] sm:text-5xl lg:text-[3.5rem]">ابتسامتك تستحق<br/><span className="text-teal-300">رعاية على مستوى أفضل</span></h1>
              <p className="mt-5 max-w-xl text-sm leading-8 text-slate-200 sm:text-base">اكتشف أطباء الأسنان والعيادات المعتمدة في مدينتك، تعرّف على التخصص المناسب، واطلب موعدك وتابع رحلتك العلاجية من مكان واحد.</p>
              <div className="mt-8 flex flex-wrap gap-3"><a href="#doctor-directory" className="inline-flex items-center gap-2 rounded-xl bg-teal-300 px-6 py-3.5 text-sm font-black text-[#063b3c] shadow-lg transition hover:-translate-y-0.5 hover:bg-teal-200"><Search size={18}/> ابحث عن طبيب</a><Link to="/register-dentist" className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/15">انضم كطبيب <ArrowLeft size={17}/></Link></div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/15 pt-5 text-xs font-bold text-teal-100"><span className="inline-flex items-center gap-2"><ShieldCheck size={16}/> أطباء بعد مراجعة الإدارة</span><span className="inline-flex items-center gap-2"><MessageCircle size={16}/> تواصل خاص داخل المنصة</span><span className="inline-flex items-center gap-2"><CalendarCheck size={16}/> متابعة طلبات الحجز</span></div>
            </div>
            <div className="relative mx-auto w-full max-w-md"><div className="absolute -inset-4 rounded-[2rem] border border-teal-200/15"/><div className="relative overflow-hidden rounded-[1.7rem] border border-white/15 bg-white p-5 text-slate-800 shadow-2xl sm:p-6">
              <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-extrabold text-teal-700">ابدأ البحث</p><h2 className="mt-1 text-xl font-black text-slate-900">اعثر على الرعاية المناسبة</h2></div><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><Stethoscope size={23}/></span></div>
              <label className="mb-3 block text-xs font-extrabold text-slate-500">اسم الطبيب أو العيادة<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="مثال: اسم الطبيب أو العيادة" className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"/></label>
              <label className="mb-3 block text-xs font-extrabold text-slate-500">المدينة<select value={city} onChange={e=>setCity(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"><option value="">كل المدن</option>{cities.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
              <label className="mb-5 block text-xs font-extrabold text-slate-500">التخصص<select value={specialty} onChange={e=>setSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"><option value="">جميع التخصصات</option>{specialtyCategories.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
              <a href="#doctor-directory" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#087f78] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#066b66]">عرض الأطباء المتاحين <ArrowLeft size={17}/></a>
              <p className="mt-3 text-center text-[11px] font-semibold text-slate-400">نتائج البحث حسب البيانات المتاحة في المنصة</p>
            </div></div>
          </div>
        </section>

        <section className="mb-12 grid gap-4 sm:grid-cols-3">
          {[{n:availableDentists.length,label:"طبيب معتمد",icon:"👨‍⚕️"},{n:activeClinics.length,label:"عيادة متاحة",icon:"🏥"},{n:specialtyCategories.length-1,label:"مجالاً وتخصصاً",icon:"🦷"}].map(item=><article key={item.label} className="flex items-center gap-4 rounded-2xl border border-teal-100/80 bg-white/90 p-5 shadow-sm backdrop-blur"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-2xl">{item.icon}</span><span><b className="block text-2xl font-black text-teal-800">{item.n}</b><small className="text-sm font-bold text-slate-500">{item.label}</small></span></article>)}
        </section>

        <section id="doctor-directory" className="mb-14 scroll-mt-28">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-sm font-extrabold text-teal-700">دليل الأطباء</p><h2 className="mt-1 text-3xl font-black text-slate-900">اختر الطبيب المناسب لك</h2><p className="mt-2 text-sm text-slate-500">ابحث بالاسم أو المدينة أو التخصص، ثم انتقل إلى صفحة العيادة لطلب الحجز.</p></div>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-600">ترتيب الأسماء<select value={doctorOrder} onChange={e=>setDoctorOrder(e.target.value as "asc"|"desc")} className="rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="asc">أ إلى ي</option><option value="desc">ي إلى أ</option></select></label>
          </div>
          <div className="mb-6 grid gap-3 rounded-3xl border border-teal-100 bg-white/95 p-4 shadow-sm sm:grid-cols-3">
            <label className="text-xs font-extrabold text-slate-500">بحث سريع<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="اسم الطبيب أو العيادة..." className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"/></label>
            <label className="text-xs font-extrabold text-slate-500">المدينة<select value={city} onChange={e=>setCity(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800"><option value="">كل المدن</option>{cities.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
            <label className="text-xs font-extrabold text-slate-500">التخصص<select value={specialty} onChange={e=>setSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800"><option value="">كل التخصصات</option>{specialtyCategories.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
          </div>
          <div className="mb-4 flex items-center justify-between"><p className="text-sm font-bold text-slate-500">النتائج: <span className="text-teal-800">{filteredDentists.length} طبيب</span></p><button onClick={()=>{setSearch("");setCity("");setSpecialty("");setDoctorOrder("asc");}} className="text-xs font-extrabold text-teal-700 hover:text-teal-900">إعادة ضبط الفلاتر</button></div>
          {loading ? <div className="rounded-3xl border bg-white p-12 text-center text-slate-500">جارٍ تحميل دليل الأطباء...</div> : error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-700">{error}</div> : filteredDentists.length === 0 ? <div className="rounded-3xl border border-dashed border-teal-200 bg-white/80 p-12 text-center"><div className="mb-3 text-5xl">🦷</div><h3 className="font-black text-slate-800">لا توجد نتائج مطابقة حالياً</h3><p className="mt-2 text-sm text-slate-500">جرّب تغيير المدينة أو التخصص، أو امسح خيارات البحث.</p></div> :
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{filteredDentists.map(d=>{const clinic=activeClinics.find(c=>c.id===d.clinic_id);return <article key={d.id} className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl"><div className="flex items-center gap-4 p-5">{d.image_url?<img src={d.image_url} alt={d.full_name} className="h-20 w-20 rounded-2xl object-cover ring-2 ring-teal-50"/>:<div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-50 to-cyan-100 text-4xl">👨‍⚕️</div>}<div className="min-w-0"><h3 className="truncate font-black text-slate-900">{d.full_name}</h3><p className="mt-1 text-sm font-extrabold text-teal-700">{d.specialty||"طبيب أسنان عام"}</p><p className="mt-1 truncate text-xs text-slate-500">{clinic ? `${clinic.name} · ${clinic.city}` : "بيانات العيادة غير متاحة حالياً"}</p></div></div><div className="px-5 pb-5"><p className="min-h-12 text-sm leading-6 text-slate-600">{d.bio||"طبيب ضمن شبكة Dental World المعتمدة."}</p>{clinic?.is_active ? <Link to={"/clinic/"+clinic.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white transition hover:bg-teal-800">عرض العيادة وطلب موعد</Link> : <p className="mt-4 rounded-xl bg-amber-50 px-3 py-3 text-center text-xs font-bold text-amber-800">العيادة مخفية حالياً، والطبيب معتمد لكنه غير متاح للحجز مؤقتاً</p>}</div></article>;})}</div>}
        </section>


        <section id="clinic-search" className="mb-14 scroll-mt-28">
          <div className="mb-6"><p className="text-sm font-extrabold text-teal-700">شبكة العيادات</p><h2 className="mt-1 text-3xl font-black text-slate-900">استكشف العيادات المتاحة</h2><p className="mt-2 text-sm text-slate-500">شاهد العيادات المعتمدة والأطباء المرتبطين بها.</p></div>
          {loading ? <div className="rounded-3xl bg-white p-10 text-center text-slate-500">جارٍ تحميل العيادات...</div> : filteredClinics.length===0 ? <div className="rounded-3xl border border-dashed bg-white p-10 text-center text-slate-500">لا توجد عيادات تطابق خيارات البحث الحالية.</div> :
            <div className="grid gap-6 md:grid-cols-2">{filteredClinics.map(c=>{const docs=availableDentists.filter(d=>d.clinic_id===c.id);return <article key={c.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="relative h-48 bg-gradient-to-br from-teal-100 to-cyan-50">{c.image_url?<img src={c.image_url} alt={c.name} className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-6xl">🏥</div>}<span className="absolute bottom-3 right-3 rounded-full bg-white/90 px-3 py-1 text-xs font-extrabold text-teal-800 shadow">{c.city}</span></div><div className="p-6"><h3 className="text-xl font-black text-slate-900">{c.name}</h3>{c.address&&<p className="mt-2 text-sm text-slate-500">📍 {c.address}</p>}{c.description&&<p className="mt-3 text-sm leading-7 text-slate-600">{c.description}</p>}<p className="mt-4 text-sm font-bold text-teal-800">{docs.length} طبيب ضمن المنصة</p><Link to={"/clinic/"+c.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white hover:bg-teal-800">عرض العيادة</Link></div></article>;})}</div>}
        </section>


        <section id="specialties" className="mb-14 scroll-mt-28">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-extrabold text-teal-700">اكتشف حسب التخصص</p><h2 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">ما الخدمة التي تبحث عنها؟</h2><p className="mt-2 text-sm text-slate-500">اختر التخصص لعرض الأطباء المتاحين ضمنه.</p></div><button type="button" onClick={()=>{setSpecialty("");document.getElementById("doctor-directory")?.scrollIntoView({behavior:"smooth"});}} className="text-sm font-extrabold text-teal-700 hover:text-teal-900">كل التخصصات <ArrowLeft size={15} className="inline"/></button></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              {name:"طبيب أسنان عام",icon:<Stethoscope size={25}/>,desc:"الفحص والعناية العامة"},
              {name:"تقويم الأسنان",icon:<Activity size={25}/>,desc:"تصحيح ترتيب الأسنان"},
              {name:"علاج العصب",icon:<HeartPulse size={25}/>,desc:"علاج الجذور والألم"},
              {name:"جراحة الفم والأسنان",icon:<Scan size={25}/>,desc:"إجراءات وجراحات الفم"},
              {name:"تركيبات وتجميل الأسنان",icon:<Sparkles size={25}/>,desc:"ابتسامة وترميم الأسنان"},
              {name:"زراعة الأسنان",icon:<ShieldCheck size={25}/>,desc:"تعويض الأسنان المفقودة"},
              {name:"أمراض اللثة",icon:<Activity size={25}/>,desc:"صحة اللثة وعلاجها"},
              {name:"طب أسنان الأطفال",icon:<Baby size={25}/>,desc:"رعاية أسنان الصغار"},
              {name:"طب الفم",icon:<Smile size={25}/>,desc:"تشخيص أمراض الفم"},
              {name:"تخصص آخر",icon:<Building2 size={25}/>,desc:"تخصصات إضافية"},
            ].map(item=><button key={item.name} type="button" onClick={()=>{setSpecialty(item.name);document.getElementById("doctor-directory")?.scrollIntoView({behavior:"smooth"});}} className={`group rounded-2xl border p-4 text-right shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg ${specialty===item.name?"border-teal-500 bg-teal-50 ring-2 ring-teal-100":"border-slate-200 bg-white hover:border-teal-200"}`}>
              <span className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl transition ${specialty===item.name?"bg-teal-700 text-white":"bg-teal-50 text-teal-700 group-hover:bg-teal-700 group-hover:text-white"}`}>{item.icon}</span><span className="block text-sm font-black leading-6 text-slate-900">{item.name}</span><span className="mt-1 block text-[11px] leading-5 text-slate-500">{item.desc}</span><span className="mt-3 inline-flex items-center gap-1 text-[11px] font-extrabold text-teal-700">{availableDentists.filter(d=>specialtyGroup(d.specialty)===item.name).length} طبيب <ArrowLeft size={13}/></span>
            </button>)}
          </div>
        </section>


        <section id="features" className="mb-14 scroll-mt-28">
          <div className="mb-6 text-center"><p className="text-sm font-extrabold text-teal-700">لماذا Dental World؟</p><h2 className="mt-2 text-3xl font-black text-slate-900">كل ما تحتاجه في مكان واحد</h2><p className="mt-2 text-sm text-slate-500">أدوات عملية تجعل تجربة المريض والطبيب أكثر سهولة وتنظيماً.</p></div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[{i:"🔎",t:"بحث ذكي",d:"اعثر على الطبيب حسب التخصص والمدينة والاسم."},{i:"📅",t:"حجز منظم",d:"اطلب الموعد واختر من الأوقات المتاحة للطبيب."},{i:"💬",t:"محادثة خاصة",d:"تواصل مع الطبيب داخل التطبيق مع الحفاظ على خصوصية المحادثة."},{i:"🔔",t:"متابعة فورية",d:"تابع حالة طلب الحجز والتنبيهات من حسابك."}].map(x=><article key={x.t} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-3xl">{x.i}</span><h3 className="mt-5 text-lg font-black text-slate-900">{x.t}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{x.d}</p></article>)}
          </div>
        </section>


        <section id="how-it-works" className="mb-14 scroll-mt-28 rounded-[2rem] bg-gradient-to-l from-[#073b3b] to-[#0b7772] p-7 text-white shadow-xl sm:p-10">
          <div className="mb-7 text-center"><p className="text-sm font-extrabold text-cyan-200">بكل بساطة</p><h2 className="mt-2 text-3xl font-black">كيف تبدأ رحلتك؟</h2></div>
          <div className="grid gap-5 md:grid-cols-3">{[{n:"01",t:"ابحث",d:"اختر المدينة والتخصص المناسب لك."},{n:"02",t:"اختر الطبيب",d:"تعرّف على الطبيب والعيادة المتاحة."},{n:"03",t:"اطلب موعدك",d:"أرسل طلب الحجز وتابع الرد من حسابك."}].map(x=><article key={x.n} className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur"><span className="text-sm font-black text-cyan-200">{x.n}</span><h3 className="mt-2 text-xl font-black">{x.t}</h3><p className="mt-2 text-sm leading-7 text-teal-50">{x.d}</p></article>)}</div>
        </section>







        <section className="mb-8 overflow-hidden rounded-[2rem] border border-teal-100 bg-white p-7 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-10">
          <div><p className="text-sm font-extrabold text-teal-700">للأطباء وعيادات الأسنان</p><h2 className="mt-2 text-2xl font-black text-slate-900">انضم إلى شبكة Dental World</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">قدّم بياناتك المهنية واسم العيادة، وسيتولى فريق الإدارة مراجعة طلب الانضمام.</p></div>
          <Link to="/register-dentist" className="mt-5 inline-flex shrink-0 items-center justify-center rounded-xl bg-teal-700 px-7 py-3.5 text-sm font-black text-white shadow-lg transition hover:bg-teal-800 sm:mt-0">تسجيل طبيب جديد</Link>
        </section>
      </main>
      <footer className="border-t border-teal-900/10 bg-[#062f32] px-5 py-9 text-center text-teal-100">
        <div className="text-2xl">🦷</div><b className="mt-2 block text-lg font-black text-white">Dental World · عالم طب الأسنان</b><p className="mt-2 text-xs text-teal-200">منصة رقمية لتنظيم الوصول إلى خدمات طب الأسنان في ليبيا</p><p className="mt-5 text-[11px] text-teal-300/70">© {new Date().getFullYear()} Dental World. جميع الحقوق محفوظة.</p><div className="mt-3 flex justify-center gap-5 text-xs font-semibold text-teal-200"><Link to="/legal/terms" className="underline underline-offset-4 hover:text-white">شروط الاستخدام</Link><Link to="/legal/privacy" className="underline underline-offset-4 hover:text-white">سياسة الخصوصية</Link></div>
      </footer>
    </div>
  );
}


function DentistSignupReturnHandler() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    const getMatchingDentistDraftId = (session: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"] | null) => {
      const user = session?.user;
      const email = user?.email?.trim().toLowerCase() || "";
      if (!email) return "";
      const requestedDraftId = new URLSearchParams(location.search).get("draftId") || "";

      let localEnvelope: { savedAt?: number; draftId?: string; draft?: { email?: string } } | null = null;
      try {
        const saved = localStorage.getItem("dental-world-dentist-registration-draft");
        if (saved) localEnvelope = JSON.parse(saved);
      } catch {
        return "";
      }

      const localIsFresh = !!localEnvelope?.draft && typeof localEnvelope.savedAt === "number" &&
        Date.now() - localEnvelope.savedAt <= 48 * 60 * 60 * 1000;
      const localMatches = !!localIsFresh &&
        localEnvelope?.draft?.email?.trim().toLowerCase() === email &&
        !!localEnvelope?.draftId &&
        (!requestedDraftId || localEnvelope.draftId === requestedDraftId);

      // Prefer the exact local draft when it matches this confirmed account.
      if (localMatches) return localEnvelope?.draftId || "";

      // A stale draft for another account must not block recovery. The fallback
      // is safe only when BOTH the confirmed account email and the unique ID
      // from the confirmation URL match the draft stored in this user's Auth metadata.
      const metadataDraft = user?.user_metadata?.dentist_registration_draft as { email?: string } | undefined;
      const metadataDraftId = String(user?.user_metadata?.dentist_registration_draft_id || "");
      const metadataMatches = !!metadataDraftId &&
        (!requestedDraftId || metadataDraftId === requestedDraftId) &&
        metadataDraft?.email?.trim().toLowerCase() === email;
      return metadataMatches ? metadataDraftId : "";
    };

    const hasSignupConfirmationIntent = () => {
      const params = new URLSearchParams(location.search);
      const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
      return params.get("resume") === "confirmation" ||
        params.get("type") === "signup" ||
        params.has("code") ||
        params.has("token_hash") ||
        hashParams.get("type") === "signup" ||
        hashParams.has("access_token");
    };

    const resumeDentistRegistration = (session: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"] | null) => {
      // A saved dentist session alone must never hijack the public homepage.
      // Resume only when the current URL carries an explicit signup-confirmation callback.
      if (!active || !hasSignupConfirmationIntent() || location.pathname === "/register-dentist") return;
      if (location.pathname !== "/" && location.pathname !== "/appointments") return;
      const draftId = getMatchingDentistDraftId(session);
      if (!draftId) return;
      navigate("/register-dentist?resume=confirmation&draftId=" + encodeURIComponent(draftId), { replace: true });
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN") resumeDentistRegistration(session);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [location.pathname, location.search, navigate]);

  return null;
}


function PatientSignupReturnHandler() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    const openPatientDashboard = (session: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"] | null) => {
      const metadata = session?.user?.user_metadata;
      if (!active || !session?.user || location.pathname !== "/" || !metadata) return;
      // Never classify a dentist application as a patient, even if an older
      // account was created with the default patient role in Auth metadata.
      const isDentistRegistration = metadata.legal_registration_type === "dentist" ||
        !!metadata.dentist_registration_draft_id || !!metadata.dentist_registration_draft;
      if (!isDentistRegistration && metadata.role === "patient") {
        navigate("/appointments", { replace: true });
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") openPatientDashboard(session);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [location.pathname, navigate]);

  return null;
}

function PasswordRecoveryRedirect() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const recoveryKey = "dental-world-password-recovery";
    const params = new URLSearchParams(location.search);
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
    const isRecovery =
      params.get("flow") === "recovery" ||
      (location.pathname === "/reset-password" && params.has("code")) ||
      (params.has("token_hash") && params.get("type") === "recovery") ||
      params.get("type") === "recovery" ||
      hashParams.get("type") === "recovery";

    if (!isRecovery) return;

    try { sessionStorage.setItem(recoveryKey, "true"); } catch { /* ignore unavailable storage */ }

    // Supabase can return a recovery link as a PKCE ?code=..., a token_hash,
    // or an implicit-flow access_token in the URL fragment. Preserve the
    // complete callback URL so ResetPassword can exchange/verify it.
    if (location.pathname !== "/reset-password") {
      navigate(
        { pathname: "/reset-password", search: location.search, hash: location.hash },
        { replace: true }
      );
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  useEffect(() => {
    const recoveryKey = "dental-world-password-recovery";
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "PASSWORD_RECOVERY") return;
      try { sessionStorage.setItem(recoveryKey, "true"); } catch { /* ignore unavailable storage */ }
      if (window.location.pathname !== "/reset-password") {
        window.location.replace("/reset-password");
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  return null;
}

function App() {
  return (
    <BrowserRouter>
      <PasswordRecoveryRedirect />
      <DentistSignupReturnHandler />
      <PatientSignupReturnHandler />
      <SessionManager />
      <NotificationSound />
      <PushNotificationManager />
      <ThemeToggle />

      <Suspense fallback={<div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-bold text-slate-600">جارٍ تحميل الصفحة...</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/legal/terms" element={<TermsOfUse />} />
        <Route path="/legal/privacy" element={<PrivacyPolicy />} />
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/clinic/:id" element={<ClinicDetails />} />
        <Route path="/chat/:appointmentId" element={<ProtectedRoute><AppointmentChat /></ProtectedRoute>} />
        <Route path="/register-clinic" element={<Navigate to="/" replace />} />
        <Route path="/register-dentist" element={<DentistRegistration />} />
        <Route path="/dentist/status" element={<DentistApplicationStatus />} />
        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/clinic-portal" element={<ProtectedRoute><ClinicPortal /></ProtectedRoute>} />

        <Route
          path="/appointments"
          element={
            <ProtectedRoute requiredRole="patient">
              <PatientDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dentist/schedule"
          element={
            <ProtectedRoute requiredRole="dentist">
              <DentistSchedule />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
        
