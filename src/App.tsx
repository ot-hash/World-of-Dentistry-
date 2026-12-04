import { useEffect, useMemo, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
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
import ClinicRegistration from "./pages/ClinicRegistration";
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

function Home() {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [doctorOrder, setDoctorOrder] = useState<"asc" | "desc">("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setError("");

      const [clinicResult, dentistResult] = await Promise.all([
        supabase
          .from("clinics")
          .select("id,name,city,address,description,image_url,is_active")
          .eq("is_active", true),
        supabase
          .from("dentists")
          .select("id,clinic_id,full_name,specialty,bio,image_url,is_approved,is_active")
          .eq("is_approved", true)
          .eq("is_active", true),
      ]);

      if (clinicResult.error || dentistResult.error) {
        setError(
          clinicResult.error?.message ||
          dentistResult.error?.message ||
          "تعذر تحميل البيانات"
        );
      } else {
        setClinics((clinicResult.data || []) as Clinic[]);
        setDentists((dentistResult.data || []) as Dentist[]);
      }

      setLoading(false);
    }

    loadData();
  }, []);

  const cities = useMemo(
    () => [...new Set(clinics.map((clinic) => clinic.city).filter(Boolean))],
    [clinics]
  );

  const specialties = useMemo(
    () => [
      ...new Set(
        dentists.map((dentist) => dentist.specialty).filter(Boolean)
      ),
    ],
    [dentists]
  );

  const sortedDentists = [...dentists].sort((a, b) => { const n = a.full_name.localeCompare(b.full_name, "ar"); return doctorOrder === "asc" ? n : -n; });

  const filteredClinics = clinics.filter((clinic) => {
    const clinicDentists = dentists.filter(
      (dentist) => dentist.clinic_id === clinic.id
    );

    const matchesSearch =
      !search ||
      clinic.name.toLowerCase().includes(search.toLowerCase()) ||
      clinic.city.toLowerCase().includes(search.toLowerCase()) ||
      clinic.address.toLowerCase().includes(search.toLowerCase()) ||
      clinicDentists.some((dentist) =>
        dentist.full_name.toLowerCase().includes(search.toLowerCase())
      );

    const matchesCity = !city || clinic.city === city;

    const matchesSpecialty =
      !specialty ||
      clinicDentists.some((dentist) => dentist.specialty === specialty);

    return matchesSearch && matchesCity && matchesSpecialty;
  });

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-800 home-shell">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-5 py-4 flex justify-between items-center">
          <Link to="/" className="flex items-center gap-3">
            <span className="text-3xl">🦷</span>
            <div>
              <h1 className="text-xl font-extrabold text-teal-700">
                Dental World
              </h1>
              <p className="text-xs text-slate-500">عالم طب الأسنان</p>
            </div>
          </Link>

          <div className="flex items-center gap-2"><Link to="/register-clinic" className="hidden rounded-xl bg-teal-50 px-3 py-2 text-xs font-extrabold text-teal-800 sm:inline-flex">سجّل عيادتك</Link><Link to="/register-dentist" className="hidden rounded-xl border border-teal-200 px-3 py-2 text-xs font-extrabold text-teal-800 sm:inline-flex">سجّل كطبيب</Link><HomeAccountButton /></div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 py-10">
        <section className="relative mb-10 min-h-[390px] overflow-hidden rounded-[2rem] bg-[#073b3b] text-white shadow-2xl shadow-teal-950/15 md:min-h-[440px]">
          <img src="https://images.unsplash.com/photo-1606811971618-4486d14f3f99?auto=format&fit=crop&w=1800&q=85" alt="طبيب أسنان يفحص مريضة داخل عيادة حديثة" className="absolute inset-0 h-full w-full object-cover opacity-65"/>
          <div className="absolute inset-0 bg-gradient-to-l from-[#052f31]/95 via-[#064c4c]/75 to-[#063d42]/10"/>
          <div className="relative flex min-h-[390px] max-w-3xl flex-col justify-center p-7 sm:p-10 md:min-h-[440px] md:p-14">
            <span className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-extrabold tracking-wide text-teal-50">✦ DENTAL WORLD · LIBYA</span>
            <h2 className="max-w-2xl text-3xl font-black leading-tight sm:text-4xl md:text-5xl">ابتسامتك تبدأ من <span className="text-cyan-200">الرعاية الصحيحة</span></h2>
            <p className="mt-5 max-w-xl text-sm leading-8 text-teal-50 sm:text-base">اكتشف أفضل عيادات الأسنان والأطباء في ليبيا، واختر التخصص والموعد المناسب لك بخطوات سهلة وآمنة.</p>
            <div className="mt-7 flex flex-wrap gap-3"><a href="#doctor-directory" className="rounded-xl bg-white px-6 py-3 text-sm font-black text-teal-900 shadow-lg transition hover:-translate-y-0.5 hover:bg-cyan-50">اكتشف الأطباء</a><a href="#clinic-search" className="rounded-xl border border-white/40 bg-white/10 px-6 py-3 text-sm font-bold text-white backdrop-blur hover:bg-white/20">ابحث عن عيادة</a><Link to="/register-clinic" className="rounded-xl bg-cyan-300 px-6 py-3 text-sm font-black text-teal-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-cyan-200">+ سجّل عيادتك</Link><Link to="/register-dentist" className="rounded-xl border border-white/50 bg-white/10 px-6 py-3 text-sm font-extrabold text-white backdrop-blur transition hover:bg-white/20">+ سجّل كطبيب</Link></div>
          </div>
        </section>


        <section id="doctor-directory" className="mb-12 scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-sm font-extrabold text-teal-700">اختصاصيون معتمدون</p><h2 className="mt-1 text-2xl font-black">تعرّف على أطبائنا</h2><p className="mt-2 text-sm text-slate-500">اختر الطبيب المناسب وابدأ طلب الحجز من داخل Dental World.</p></div>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-600">ترتيب الأسماء <select value={doctorOrder} onChange={(e) => setDoctorOrder(e.target.value as "asc" | "desc")} className="rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="asc">أ إلى ي</option><option value="desc">ي إلى أ</option></select></label>
          </div>
          {loading ? <p className="rounded-2xl bg-white p-8 text-center text-slate-500">جاري تحميل الأطباء...</p> : sortedDentists.length === 0 ? <p className="rounded-2xl border bg-white p-8 text-center text-slate-500">سيظهر الأطباء المعتمدون هنا قريباً.</p> :
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{sortedDentists.map((dentist) => { const homeClinic = clinics.find((item) => item.id === dentist.clinic_id); return <article key={dentist.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
              <div className="flex items-center gap-4 p-5">{dentist.image_url ? <img src={dentist.image_url} alt={dentist.full_name} className="h-20 w-20 rounded-2xl object-cover"/> : <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-teal-50 text-4xl">👨‍⚕️</div>}<div className="min-w-0"><h3 className="font-black text-slate-900">{dentist.full_name}</h3><p className="mt-1 text-sm font-bold text-teal-700">{dentist.specialty || "طب وجراحة الأسنان"}</p><p className="mt-1 text-xs text-slate-500">{homeClinic?.name || "عيادة معتمدة"}</p></div></div>
              <div className="px-5 pb-5"><p className="min-h-12 text-sm leading-6 text-slate-600">{dentist.bio || "طبيب ضمن شبكة Dental World المعتمدة."}</p>{homeClinic ? <Link to={"/clinic/" + homeClinic.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white">احجز أو اطلب استشارة</Link> : <span className="mt-4 block rounded-xl bg-slate-100 py-3 text-center text-sm font-bold text-slate-500">غير متاح للحجز حالياً</span>}</div>
            </article>;})}</div>}
        </section>
        <section id="clinic-search" className="bg-white rounded-3xl border shadow-sm p-6 mb-10">
          <h2 className="text-xl font-bold mb-5">
            ابحث عن عيادة أو طبيب
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="اسم العيادة أو الطبيب..."
              className="w-full border border-slate-200 rounded-xl p-3 outline-none focus:border-teal-600"
            />

            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full border border-slate-200 rounded-xl p-3 bg-white"
            >
              <option value="">كل المدن</option>
              {cities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="w-full border border-slate-200 rounded-xl p-3 bg-white"
            >
              <option value="">كل التخصصات</option>
              {specialties.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => {
              setSearch("");
              setCity("");
              setSpecialty("");
            }}
            className="text-teal-700 font-bold mt-4"
          >
            مسح خيارات البحث
          </button>
        </section>

        <section>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-extrabold">
              العيادات المتاحة
            </h2>
            <span className="text-sm text-slate-500">
              {filteredClinics.length} عيادة
            </span>
          </div>

          {loading && (
            <p className="text-center py-16 text-slate-500">
              جاري تحميل العيادات والأطباء...
            </p>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-5">
              حدث خطأ أثناء تحميل البيانات: {error}
            </div>
          )}

          {!loading && !error && filteredClinics.length === 0 && (
            <div className="bg-white border rounded-2xl p-10 text-center">
              <div className="text-5xl mb-4">🏥</div>
              <h3 className="font-bold text-xl mb-2">
                لا توجد عيادات متاحة حالياً
              </h3>
              <p className="text-slate-500">
                ستظهر العيادات هنا عند إضافتها واعتمادها من الإدارة.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredClinics.map((clinic) => {
              const clinicDentists = dentists.filter(
                (dentist) => dentist.clinic_id === clinic.id
              );

              return (
                <article
                  key={clinic.id}
                  className="bg-white border rounded-3xl overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                >
                  {clinic.image_url ? (
                    <img
                      src={clinic.image_url}
                      alt={clinic.name}
                      className="w-full h-48 object-cover"
                    />
                  ) : (
                    <div className="h-40 bg-teal-50 flex items-center justify-center text-6xl">
                      🏥
                    </div>
                  )}

                  <div className="p-6">
                    <h3 className="text-xl font-extrabold text-slate-800">
                      {clinic.name}
                    </h3>

                    <p className="text-teal-700 mt-2 font-semibold">
                      📍 {clinic.city}
                    </p>

                    {clinic.address && (
                      <p className="text-slate-500 text-sm mt-2">
                        العنوان: {clinic.address}
                      </p>
                    )}

                    {clinic.description && (
                      <p className="text-slate-600 leading-7 mt-3">
                        {clinic.description}
                      </p>
                    )}

                    <div className="border-t mt-5 pt-5">
                      <h4 className="font-bold mb-3">
                        أطباء العيادة ({clinicDentists.length})
                      </h4>

                      {clinicDentists.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          لا يوجد أطباء معتمدون حالياً.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {clinicDentists.map((dentist) => (
                            <div
                              key={dentist.id}
                              className="flex items-center gap-3 bg-slate-50 rounded-xl p-3"
                            >
                              {dentist.image_url ? (
                                <img
                                  src={dentist.image_url}
                                  alt={dentist.full_name}
                                  className="w-12 h-12 rounded-full object-cover"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-teal-100 flex items-center justify-center text-2xl">
                                  👨‍⚕️
                                </div>
                              )}

                              <div>
                                <p className="font-bold">
                                  {dentist.full_name}
                                </p>
                                <p className="text-sm text-teal-700">
                                  {dentist.specialty || "طبيب أسنان"}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <Link
                      to={`/clinic/${clinic.id}`}
                      className="block text-center mt-6 bg-teal-700 hover:bg-teal-800 text-white rounded-xl py-3 font-bold"
                    >
                      عرض تفاصيل العيادة
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="bg-slate-900 text-slate-300 text-center py-8 mt-16">
        © {new Date().getFullYear()} Dental World – عالم طب الأسنان
        <p className="text-sm mt-2">صحتك وابتسامتك تهمنا</p>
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
        <Route path="/register-clinic" element={<ClinicRegistration />} />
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
        
