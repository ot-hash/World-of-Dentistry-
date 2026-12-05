import { useEffect, useMemo, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from "react-router-dom";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import ClinicDetails from "./pages/ClinicDetails";
import DentistSchedule from "./pages/DentistSchedule";
import PatientDashboard from "./pages/PatientDashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import HomeAccountButton from "./components/HomeAccountButton";
import SessionManager from "./components/SessionManager";
import AdminRoute from "./components/AdminRoute";
import AdminDashboard from "./pages/AdminDashboard";
import ThemeToggle from "./components/ThemeToggle";
import AppointmentChat from "./pages/AppointmentChat";
import NotificationSound from "./components/NotificationSound";
import ClinicPortal from "./pages/ClinicPortal";
import DentistRegistration from "./pages/DentistRegistration";
import { supabase } from "./lib/supabase";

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

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setError("");
      const [clinicResult, dentistResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,address,description,image_url,is_active").eq("is_active", true),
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

  const activeClinics = useMemo(() => clinics, [clinics]);
  const visibleClinicIds = useMemo(() => new Set(activeClinics.map(c => c.id)), [activeClinics]);
  const availableDentists = useMemo(() => dentists.filter(d => !!d.clinic_id && visibleClinicIds.has(d.clinic_id)), [dentists, visibleClinicIds]);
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
        <section className="relative isolate mb-10 min-h-[470px] overflow-hidden rounded-[2rem] bg-[#063b3c] text-white shadow-2xl shadow-teal-950/20 lg:min-h-[510px]">
          <img src="https://images.unsplash.com/photo-1606811971618-4486d14f3f99?auto=format&fit=crop&w=1900&q=85" alt="رعاية أسنان داخل عيادة حديثة" className="absolute inset-0 -z-20 h-full w-full object-cover"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-l from-[#042e32]/95 via-[#06484a]/85 to-[#063d42]/25"/>
          <div className="absolute -left-20 -top-24 -z-10 h-80 w-80 rounded-full border border-white/10"/>
          <div className="absolute -left-8 -top-12 -z-10 h-56 w-56 rounded-full border border-white/10"/>
          <div className="flex min-h-[470px] max-w-3xl flex-col justify-center p-7 sm:p-11 lg:min-h-[510px] lg:p-16">
            <span className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-extrabold tracking-wide text-teal-50 backdrop-blur">✦ منصة الرعاية السنية الرقمية في ليبيا</span>
            <h1 className="max-w-2xl text-4xl font-black leading-[1.35] sm:text-5xl lg:text-6xl">رعاية أفضل لأسنانك، <span className="text-cyan-200">بخطوات أسهل</span></h1>
            <p className="mt-5 max-w-xl text-sm leading-8 text-teal-50 sm:text-base">اكتشف الأطباء والعيادات، تعرّف على التخصص المناسب، واطلب موعدك من مكان واحد. تجربة منظمة تجمع المريض والطبيب في منصة واحدة.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#doctor-directory" className="rounded-xl bg-white px-6 py-3.5 text-sm font-black text-teal-900 shadow-lg transition hover:-translate-y-0.5 hover:bg-cyan-50">ابحث عن طبيب</a>
              <a href="#clinic-search" className="rounded-xl border border-white/40 bg-white/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20">استكشف العيادات</a>
              <Link to="/register-dentist" className="rounded-xl border border-cyan-200/60 bg-teal-900/30 px-6 py-3.5 text-sm font-extrabold text-cyan-50 backdrop-blur transition hover:bg-teal-800/70">أنا طبيب وأريد الانضمام</Link>
            </div>
            <div className="mt-9 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/20 pt-6 text-sm text-teal-50">
              <span>✓ طلب حجز منظم</span><span>✓ تواصل داخل المنصة</span><span>✓ تخصصات متعددة</span>
            </div>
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
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{filteredDentists.map(d=>{const clinic=activeClinics.find(c=>c.id===d.clinic_id);return <article key={d.id} className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl"><div className="flex items-center gap-4 p-5">{d.image_url?<img src={d.image_url} alt={d.full_name} className="h-20 w-20 rounded-2xl object-cover ring-2 ring-teal-50"/>:<div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-50 to-cyan-100 text-4xl">👨‍⚕️</div>}<div className="min-w-0"><h3 className="truncate font-black text-slate-900">{d.full_name}</h3><p className="mt-1 text-sm font-extrabold text-teal-700">{d.specialty||"طبيب أسنان عام"}</p><p className="mt-1 truncate text-xs text-slate-500">{clinic?.name} · {clinic?.city}</p></div></div><div className="px-5 pb-5"><p className="min-h-12 text-sm leading-6 text-slate-600">{d.bio||"طبيب ضمن شبكة Dental World المعتمدة."}</p><Link to={"/clinic/"+clinic!.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white transition hover:bg-teal-800">عرض العيادة وطلب موعد</Link></div></article>;})}</div>}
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

        <section id="clinic-search" className="mb-14 scroll-mt-28">
          <div className="mb-6"><p className="text-sm font-extrabold text-teal-700">شبكة العيادات</p><h2 className="mt-1 text-3xl font-black text-slate-900">استكشف العيادات المتاحة</h2><p className="mt-2 text-sm text-slate-500">شاهد العيادات المعتمدة والأطباء المرتبطين بها.</p></div>
          {loading ? <div className="rounded-3xl bg-white p-10 text-center text-slate-500">جارٍ تحميل العيادات...</div> : filteredClinics.length===0 ? <div className="rounded-3xl border border-dashed bg-white p-10 text-center text-slate-500">لا توجد عيادات تطابق خيارات البحث الحالية.</div> :
            <div className="grid gap-6 md:grid-cols-2">{filteredClinics.map(c=>{const docs=availableDentists.filter(d=>d.clinic_id===c.id);return <article key={c.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="relative h-48 bg-gradient-to-br from-teal-100 to-cyan-50">{c.image_url?<img src={c.image_url} alt={c.name} className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-6xl">🏥</div>}<span className="absolute bottom-3 right-3 rounded-full bg-white/90 px-3 py-1 text-xs font-extrabold text-teal-800 shadow">{c.city}</span></div><div className="p-6"><h3 className="text-xl font-black text-slate-900">{c.name}</h3>{c.address&&<p className="mt-2 text-sm text-slate-500">📍 {c.address}</p>}{c.description&&<p className="mt-3 text-sm leading-7 text-slate-600">{c.description}</p>}<p className="mt-4 text-sm font-bold text-teal-800">{docs.length} طبيب ضمن المنصة</p><Link to={"/clinic/"+c.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white hover:bg-teal-800">عرض العيادة</Link></div></article>;})}</div>}
        </section>

        <section className="mb-8 overflow-hidden rounded-[2rem] border border-teal-100 bg-white p-7 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-10">
          <div><p className="text-sm font-extrabold text-teal-700">للأطباء وعيادات الأسنان</p><h2 className="mt-2 text-2xl font-black text-slate-900">انضم إلى شبكة Dental World</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">قدّم بياناتك المهنية واسم العيادة، وسيتولى فريق الإدارة مراجعة طلب الانضمام.</p></div>
          <Link to="/register-dentist" className="mt-5 inline-flex shrink-0 items-center justify-center rounded-xl bg-teal-700 px-7 py-3.5 text-sm font-black text-white shadow-lg transition hover:bg-teal-800 sm:mt-0">تسجيل طبيب جديد</Link>
        </section>
      </main>
      <footer className="border-t border-teal-900/10 bg-[#062f32] px-5 py-9 text-center text-teal-100">
        <div className="text-2xl">🦷</div><b className="mt-2 block text-lg font-black text-white">Dental World · عالم طب الأسنان</b><p className="mt-2 text-xs text-teal-200">منصة رقمية لتنظيم الوصول إلى خدمات طب الأسنان في ليبيا</p><p className="mt-5 text-[11px] text-teal-300/70">© {new Date().getFullYear()} Dental World. جميع الحقوق محفوظة.</p>
      </footer>
    </div>
  );
}


function App() {
  return (
    <BrowserRouter>
      <SessionManager />
      <NotificationSound />
      <ThemeToggle />

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/clinic/:id" element={<ClinicDetails />} />
        <Route path="/chat/:appointmentId" element={<ProtectedRoute><AppointmentChat /></ProtectedRoute>} />
        <Route path="/register-clinic" element={<Navigate to="/" replace />} />
        <Route path="/register-dentist" element={<DentistRegistration />} />
        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/clinic-portal" element={<ProtectedRoute><ClinicPortal /></ProtectedRoute>} />

        <Route
          path="/appointments"
          element={
            <ProtectedRoute>
              <PatientDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dentist/schedule"
          element={
            <ProtectedRoute>
              <DentistSchedule />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
        
