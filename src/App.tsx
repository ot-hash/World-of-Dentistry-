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
const OralHealthAssistant = lazy(() => import("./pages/OralHealthAssistant"));
import ProtectedRoute from "./components/ProtectedRoute";
import HomeAccountButton from "./components/HomeAccountButton";
import SessionManager from "./components/SessionManager";
import AdminRoute from "./components/AdminRoute";
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AppointmentChat = lazy(() => import("./pages/AppointmentChat"));
import NotificationSound from "./components/NotificationSound";
import PushNotificationManager from "./components/PushNotificationManager";
const ClinicPortal = lazy(() => import("./pages/ClinicPortal"));
const DentistRegistration = lazy(() => import("./pages/DentistRegistration"));
const DentistApplicationStatus = lazy(() => import("./pages/DentistApplicationStatus"));
const TermsOfUse = lazy(() => import("./pages/LegalPages").then(module => ({ default: module.TermsOfUse })));
const PrivacyPolicy = lazy(() => import("./pages/LegalPages").then(module => ({ default: module.PrivacyPolicy })));
import { supabase } from "./lib/supabase";
import LanguageSwitcher from "./components/LanguageSwitcher";
import { useLanguage } from "./contexts/LanguageContext";
import { ArrowLeft, BadgeCheck, CalendarCheck, MessageCircle, Search, ShieldCheck, UserPlus } from "lucide-react";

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

type DentistOffer = { id: string; dentist_id: string; service_name: string; description: string | null; original_price: number; offer_price: number; starts_at: string; ends_at: string; is_active: boolean };

function Home() {
  const { isArabic } = useLanguage();
  const t = (ar: string, en: string) => isArabic ? ar : en;
  const location = useLocation();
  const registrationNotice = (location.state as { registrationNotice?: string } | null)?.registrationNotice;
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [offers, setOffers] = useState<DentistOffer[]>([]);
  const [search, setSearch] = useState("");
  const [searchType, setSearchType] = useState<"all" | "dentist" | "clinic" | "hospital">("all");
  const [selectedCity, setSelectedCity] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [myDentistApplication, setMyDentistApplication] = useState<DentistApplicationStatus | null>(null);

  const demoDentists = [
    { id:"demo-01", name:"مريم خالد", specialty:"طب أسنان الأطفال", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 6 سنوات في رعاية أسنان الأطفال، مع دورة افتراضية في الوقاية والتعامل مع قلق الأطفال. الشهادات والخبرات هنا أمثلة شكلية وليست مؤهلات حقيقية.", photo:"/demo-dentist-hijab-01.svg" },
    { id:"demo-02", name:"أحمد سالم", specialty:"علاج العصب", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 8 سنوات في علاج الجذور، مع شهادة تدريب افتراضية في تقنيات علاج العصب. جميع الشهادات والخبرات أمثلة غير حقيقية.", photo:"https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=500&q=85" },
    { id:"demo-03", name:"سارة منصور", specialty:"تقويم الأسنان", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 5 سنوات في تقويم الأسنان، مع دورة افتراضية في تخطيط الابتسامة ومتابعة الحالات. البيانات المهنية غير حقيقية.", photo:"/demo-dentist-hijab-02.svg" },
    { id:"demo-04", name:"يوسف عمران", specialty:"جراحة الفم والأسنان", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 7 سنوات في جراحة الفم، مع تدريب افتراضي في مبادئ التعقيم والرعاية بعد الإجراءات. لا يمثل اعتماداً طبياً.", photo:"https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=500&q=85" },
    { id:"demo-05", name:"ليلى فتحي", specialty:"تركيبات وتجميل الأسنان", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 6 سنوات في ترميم وتجميل الأسنان، مع دورة افتراضية في مواد الحشوات التجميلية. الشهادات المذكورة افتراضية.", photo:"/demo-dentist-hijab-03.svg" },
    { id:"demo-06", name:"معتز فرج", specialty:"زراعة الأسنان", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 9 سنوات في زراعة الأسنان، مع برنامج تدريبي افتراضي في التخطيط للحالات. لا توجد شهادة حقيقية مرتبطة بهذا الملف.", photo:"https://images.unsplash.com/photo-1582750433449-648ed127bb54?auto=format&fit=crop&w=500&q=85" },
    { id:"demo-07", name:"نور الهدى علي", specialty:"أمراض اللثة", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 5 سنوات في أمراض اللثة، مع دورة افتراضية في العناية الدورية باللثة. جميع التفاصيل للتصميم فقط.", photo:"/demo-dentist-hijab-04.svg" },
    { id:"demo-08", name:"عبدالله ناصر", specialty:"طبيب أسنان عام", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 10 سنوات في طب الأسنان العام، مع تدريب افتراضي في الفحص الوقائي وخطط العلاج. لا يمثل سيرة ذاتية حقيقية.", photo:"https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=500&q=85" },
    { id:"demo-09", name:"هبة إبراهيم", specialty:"علاج العصب", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 7 سنوات في علاج العصب، مع دورة افتراضية في تشخيص آلام الأسنان. جميع المؤهلات المعروضة أمثلة شكلية.", photo:"/demo-dentist-hijab-05.svg" },
    { id:"demo-10", name:"أنس محمود", specialty:"تركيبات وتجميل الأسنان", bio:"ملف تجريبي فقط: نموذج خبرة افتراضية لمدة 6 سنوات في التركيبات والتجميل، مع دورة افتراضية في تصميم الابتسامة. لا تمثل هذه البيانات شهادات حقيقية.", photo:"https://images.unsplash.com/photo-1622902046580-2b47f47f5471?auto=format&fit=crop&w=500&q=85" },
  ];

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
      const now = new Date().toISOString();
      const [clinicResult, dentistResult, offerResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,description,image_url,is_active"),
        supabase.from("dentists").select("id,clinic_id,full_name,specialty,bio,image_url,is_approved,is_active").eq("is_approved", true).eq("is_active", true),
        supabase.from("dentist_offers").select("id,dentist_id,service_name,description,original_price,offer_price,starts_at,ends_at,is_active").eq("is_active", true).lte("starts_at", now).gt("ends_at", now),
      ]);
      if (!active) return;
      if (clinicResult.error || dentistResult.error) setError(clinicResult.error?.message || dentistResult.error?.message || "تعذر تحميل البيانات");
      else { setClinics((clinicResult.data || []) as Clinic[]); setDentists((dentistResult.data || []) as Dentist[]); setOffers((offerResult.data || []) as DentistOffer[]); }
      setLoading(false);
    }
    void loadData();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshDirectory = async () => {
      const now = new Date().toISOString();
      const [clinicResult, dentistResult, offerResult] = await Promise.all([
        supabase.from("clinics").select("id,name,city,description,image_url,is_active"),
        supabase.from("dentists").select("id,clinic_id,full_name,specialty,bio,image_url,is_approved,is_active").eq("is_approved", true).eq("is_active", true),
        supabase.from("dentist_offers").select("id,dentist_id,service_name,description,original_price,offer_price,starts_at,ends_at,is_active").eq("is_active", true).lte("starts_at", now).gt("ends_at", now),
      ]);
      if (!active || clinicResult.error || dentistResult.error) return;
      setClinics((clinicResult.data || []) as Clinic[]);
      setDentists((dentistResult.data || []) as Dentist[]);
      setOffers((offerResult.data || []) as DentistOffer[]);
    };
    const channel = supabase.channel("public-dentist-directory")
      .on("postgres_changes", { event: "*", schema: "public", table: "dentists" }, () => { void refreshDirectory(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "clinics" }, () => { void refreshDirectory(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "dentist_offers" }, () => { void refreshDirectory(); })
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
  const availableCities = useMemo(() => Array.from(new Set(activeClinics.map(c => c.city).filter(Boolean))).sort((a,b) => a.localeCompare(b, "ar")), [activeClinics]);
  const availableDentists = useMemo(() => dentists.filter(d => !!d.clinic_id), [dentists]);
  const filteredDentists = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("ar");
    const offerDentistIds = new Set(offers.map(offer => offer.dentist_id));
    return availableDentists.filter(d => {
      const clinic = activeClinics.find(c => c.id === d.clinic_id);
      const matchesCity = selectedCity === "all" || clinic?.city === selectedCity;
      return matchesCity && (!q || [d.full_name, d.specialty, clinic?.name, clinic?.city].some(v => (v || "").toLocaleLowerCase("ar").includes(q)));
    }).sort((a, b) => Number(offerDentistIds.has(b.id)) - Number(offerDentistIds.has(a.id)));
  }, [availableDentists, activeClinics, search, offers, selectedCity]);
  const filteredClinics = useMemo(() => activeClinics.filter(clinic => {
    const q = search.trim().toLocaleLowerCase("ar");
    const clinicDentists = availableDentists.filter(d => d.clinic_id === clinic.id);
    const matchesCity = selectedCity === "all" || clinic.city === selectedCity;
    return matchesCity && (!q || [clinic.name, clinic.city, ...clinicDentists.map(d => d.full_name)].some(v => (v || "").toLocaleLowerCase("ar").includes(q)));
  }), [activeClinics, availableDentists, search, selectedCity]);

  return (
    <div dir={isArabic ? "rtl" : "ltr"} className="min-h-screen overflow-x-hidden bg-[#f4f8f8] text-slate-800 home-shell">
      {registrationNotice && <div role="status" className="mx-auto mt-4 max-w-7xl rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-bold leading-7 text-emerald-800">{registrationNotice}</div>}
      <header className="sticky top-0 z-30 border-b border-white/70 bg-white/90 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-800 to-cyan-500 text-3xl text-white shadow-lg">🦷</span>
            <span><b className="block text-lg font-black tracking-tight text-teal-900">Dental World</b><small className="text-xs font-semibold text-slate-500">{t("عالم طب الأسنان · ليبيا","Dental care in Libya")}</small></span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-bold text-slate-600 sm:flex">
            <a href="#doctor-directory" className="transition hover:text-teal-700">{t("الأطباء","Dentists")}</a>
            <a href="#clinic-search" className="transition hover:text-teal-700">{t("العيادات","Clinics")}</a>
            <Link to="/oral-health-assistant" className="transition hover:text-teal-700">{t("مساعد الأسنان","Dental Assistant")}</Link>
          </nav>
          <div className="flex items-center gap-2">
            <HomeAccountButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-9">
        {myDentistApplication && <section role="status" className="mb-7 rounded-2xl border-2 border-amber-200 bg-amber-50 p-5 shadow-sm"><p className="font-black text-amber-900">{t("طلب انضمام الطبيب قيد المراجعة","Dentist application under review")}</p><p className="mt-1 text-sm leading-6 text-amber-900">أهلاً د. {myDentistApplication.full_name}، استلمنا طلبك بنجاح وفريق الإدارة يراجعه حالياً.</p><p className="mt-2 break-all text-sm font-bold text-amber-950" dir="ltr">{myDentistApplication.contact_email}</p></section>}

        <section className="relative mb-9 w-screen max-w-none overflow-hidden bg-[#073b40] text-white shadow-2xl shadow-teal-950/15" style={{ marginInline: "calc(50% - 50vw)" }}>
          <style>{`@keyframes dentalHeroFade { 0%, 28% { opacity: 1; } 34%, 94% { opacity: 0; } 100% { opacity: 1; } } .dental-hero-slide { animation: dentalHeroFade 21s infinite; } .dental-hero-slide:nth-child(2) { animation-delay: 7s; opacity: 0; } .dental-hero-slide:nth-child(3) { animation-delay: 14s; opacity: 0; } @media (prefers-reduced-motion: reduce) { .dental-hero-slide { animation: none !important; } .dental-hero-slide:first-child { opacity: 1 !important; } .dental-hero-slide:not(:first-child) { display: none; } }`}</style>
          <div className="absolute inset-0">
            <div className="dental-hero-slide absolute inset-0 bg-cover bg-center" style={{backgroundImage:"url('https://images.unsplash.com/photo-1606811971618-4486d14f3f99?auto=format&fit=crop&w=2000&q=90')"}} />
            <div className="dental-hero-slide absolute inset-0 bg-cover bg-center" style={{backgroundImage:"url('https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=2000&q=90')"}} />
            <div className="dental-hero-slide absolute inset-0 bg-cover bg-center" style={{backgroundImage:"url('https://images.unsplash.com/photo-1609840114035-3c981b782dfe?auto=format&fit=crop&w=2000&q=90')"}} />
          </div>
          <div className="absolute inset-0 bg-gradient-to-l from-[#06363b]/45 via-[#06363b]/20 to-[#06363b]/10" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#062f35]/15 via-transparent to-transparent" />
          <div className="relative z-10 mx-auto max-w-7xl px-5 py-12 sm:px-10 sm:py-16 lg:py-20">
            <div className="max-w-3xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-teal-100/25 bg-white/10 px-4 py-2 text-xs font-extrabold text-teal-50 backdrop-blur-sm"><BadgeCheck size={16}/> {t("منصة الرعاية السنية الرقمية في ليبيا","Your dental-care destination in Libya")}</span>
              <h1 className="mt-5 text-3xl font-black leading-[1.4] sm:text-5xl">{t("ابتسامتك تستحق","Your smile deserves")}<br/><span className="text-teal-200">{t("رعاية أفضل كل يوم","better care every day")}</span></h1>
              <p className="mt-3 max-w-xl text-sm leading-7 text-white/90 sm:text-base">{t("اعثر على طبيبك أو عيادتك أو مستشفى الأسنان المناسب، واختر مدينتك لتبدأ البحث.","Find the right dentist, clinic, or dental hospital. Choose your city and start exploring.")}</p>
              <Link to="/register-dentist" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-black text-white backdrop-blur-sm transition hover:bg-white/20"><UserPlus size={16}/>{t("انضم إلينا كطبيب","Join us as a dentist")}</Link>
            </div>
            <div className="mt-7 max-w-4xl rounded-2xl border border-white/40 bg-[#06363b]/25 p-3 text-white shadow-2xl backdrop-blur-sm sm:p-4">
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t("نوع البحث","Search category")}>
                {([{id:"all",ar:"الكل",en:"All",icon:"⌕"},{id:"dentist",ar:"طبيب",en:"Dentist",icon:"♙"},{id:"clinic",ar:"عيادة",en:"Clinic",icon:"✚"},{id:"hospital",ar:"مستشفى",en:"Hospital",icon:"▦"}] as const).map(item=><button key={item.id} type="button" onClick={()=>setSearchType(item.id)} className={`rounded-xl px-4 py-2 text-xs font-black transition ${searchType===item.id?"bg-teal-700 text-white shadow":"bg-white/15 text-white hover:bg-white/25"}`}>{item.ar === "الكل" ? t("الكل","All") : item.id==="dentist"?t("طبيب","Dentist"):item.id==="clinic"?t("عيادة","Clinic"):t("مستشفى","Hospital")}</button>)}
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_190px_auto]">
                <label className="flex min-w-0 items-center gap-3 rounded-xl border border-white/55 bg-[#062f35]/35 px-4 text-white shadow-sm backdrop-blur-sm"><Search size={19} className="shrink-0 text-teal-700"/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")document.getElementById(searchType==="clinic"||searchType==="hospital"?"clinic-search":"doctor-directory")?.scrollIntoView({behavior:"smooth"});}} placeholder={t("اسم الطبيب أو المنشأة أو التخصص...","Name, facility, or specialty...")} className="w-full min-w-0 bg-transparent py-3.5 text-sm font-semibold text-white outline-none placeholder:text-white/75"/></label>
                <label className="flex items-center gap-2 rounded-xl border border-white/55 bg-[#062f35]/35 px-3 text-white shadow-sm backdrop-blur-sm"><span className="text-teal-700">⌖</span><select aria-label={t("اختر المدينة","Choose city")} value={selectedCity} onChange={e=>setSelectedCity(e.target.value)} className="w-full min-w-0 bg-transparent py-3.5 text-sm font-bold text-white outline-none [&>option]:bg-[#073b40] [&>option]:text-white"><option value="all">{t("كل المدن","All cities")}</option>{availableCities.map(city=><option key={city} value={city}>{city}</option>)}</select></label>
                <button type="button" onClick={()=>document.getElementById(searchType==="clinic"||searchType==="hospital"?"clinic-search":"doctor-directory")?.scrollIntoView({behavior:"smooth"})} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-sm font-black text-white transition hover:bg-teal-800"><Search size={17}/>{t("ابحث الآن","Search")}</button>
              </div>
              {searchType==="hospital"&&<p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold leading-6 text-amber-800">{t("سيظهر هنا دليل مستشفيات الأسنان بعد إضافة ملفات المستشفيات واعتمادها من الإدارة. لن نعرض عيادة على أنها مستشفى.","The dental-hospital directory will appear here once hospital profiles are added and verified. Clinics will never be mislabeled as hospitals.")}</p>}
            </div>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-teal-50"><span className="inline-flex items-center gap-2"><ShieldCheck size={15}/> {t("أطباء معتمدون","Verified dentists")}</span><span className="inline-flex items-center gap-2"><CalendarCheck size={15}/> {t("حجز منظم","Organized booking")}</span><span className="inline-flex items-center gap-2"><MessageCircle size={15}/> {t("تواصل آمن","Private communication")}</span></div>
          </div>
        </section>



        <section id="doctor-directory" className="mb-14 scroll-mt-28">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-sm font-extrabold text-teal-700">{t("عروض مختارة","Featured offers")}</p><h2 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">{t("اكتشف الأطباء والعروض","Discover dentists and offers")}</h2><p className="mt-2 text-sm text-slate-500">{t("تظهر العروض المميزة أولاً، ثم الأطباء المعتمدون في المنصة.","Featured offers appear first, followed by verified dentists on the platform.")}</p></div>
            <span className="rounded-full border border-teal-100 bg-white px-4 py-2 text-xs font-extrabold text-teal-800 shadow-sm">{availableDentists.length} طبيب معتمد</span>
          </div>

          <div className="mb-5 flex items-center gap-3"><span className="h-px flex-1 bg-teal-100"/><span className="text-xs font-black text-slate-500">{t("نماذج تجريبية للتصميم فقط","Design demo profiles only")}</span><span className="h-px flex-1 bg-teal-100"/></div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {demoDentists.map(d=><article key={d.id} className="group relative overflow-hidden rounded-[1.8rem] border border-slate-200 bg-white shadow-[0_14px_40px_rgba(15,70,70,0.09)] transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_22px_50px_rgba(15,70,70,0.16)]">
              
              <div className="flex items-center gap-4 p-5">
                <img src={d.photo} alt={"صورة تجريبية للدكتور "+d.name} loading="lazy" className="h-20 w-20 shrink-0 rounded-[1.1rem] object-cover ring-4 ring-teal-50 shadow-md sm:h-24 sm:w-24"/>
                <div className="min-w-0"><span className="mb-1 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black text-amber-800">{t("ملف تجريبي","Demo profile")}</span><h3 className="text-lg font-black text-slate-900">د. {d.name}</h3><p className="mt-1 text-xs font-extrabold text-teal-700">{d.specialty}</p></div>
              </div>
              <div className="px-5 pb-5"><p className="min-h-[4.5rem] text-xs leading-6 text-slate-500">{d.bio}</p><div className="mt-4 flex items-center justify-between rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5"><span className="text-[10px] font-bold text-amber-900">{t("نموذج تعريفي للتصميم فقط — ليس طبيباً حقيقياً","Design sample only — not a real dentist")}</span><span className="text-lg">ℹ️</span></div><p className="mt-3 text-center text-[11px] font-black text-slate-400">{t("لا يستقبل حجوزات — نموذج عرض فقط","Not accepting appointments — display sample only")}</p></div>
              <div className="absolute bottom-0 right-0 h-1 w-full bg-gradient-to-l from-teal-500 via-cyan-400 to-rose-400" />
            </article>)}
          </div>

          <div className="mb-5 mt-12 flex items-center gap-3"><span className="h-px flex-1 bg-teal-100"/><span className="text-xs font-black text-slate-500">{t("الأطباء المعتمدون فعلياً","Verified dentists")}</span><span className="h-px flex-1 bg-teal-100"/></div>
          {loading ? <div className="rounded-3xl border bg-white p-12 text-center text-slate-500">{t("جارٍ تحميل دليل الأطباء...","Loading dentist directory...")}</div> : error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-700">{error}</div> : filteredDentists.length === 0 ? <div className="rounded-3xl border border-dashed border-teal-200 bg-white p-10 text-center"><div className="mb-3 text-5xl">🦷</div><h3 className="font-black text-slate-800">{t("لا توجد نتائج مطابقة حالياً","No matching results right now")}</h3><p className="mt-2 text-sm text-slate-500">{t("جرّب اسماً أو تخصصاً أو مدينة مختلفة.","Try a different name, specialty, or city.")}</p></div> :
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{filteredDentists.map(d=>{const clinic=activeClinics.find(c=>c.id===d.clinic_id);return <article key={d.id} className="group overflow-hidden rounded-[1.8rem] border border-slate-200 bg-white shadow-[0_14px_40px_rgba(15,70,70,0.08)] transition duration-300 hover:-translate-y-1.5 hover:shadow-xl"><div className="flex items-center gap-4 p-5"><div className="h-20 w-20 shrink-0 overflow-hidden rounded-[1.1rem] sm:h-24 sm:w-24 bg-gradient-to-br from-teal-50 to-cyan-100 ring-4 ring-teal-50 shadow-md">{d.image_url?<img src={d.image_url} alt={d.full_name} loading="lazy" className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-5xl">🧑‍⚕️</div>}</div><div className="min-w-0"><span className="mb-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-800">{t("طبيب معتمد","Verified dentist")}</span><h3 className="text-lg font-black text-slate-900">د. {d.full_name}</h3><p className="mt-1 text-sm font-extrabold text-teal-700">{d.specialty||"طبيب أسنان عام"}</p><p className="mt-2 truncate text-xs text-slate-500">{clinic ? clinic.name+" · "+clinic.city : "بيانات العيادة غير متاحة"}</p></div></div><div className="px-5 pb-5"><p className="min-h-12 text-sm leading-6 text-slate-600">{d.bio||"طبيب معتمد ضمن شبكة Dental World."}</p>{offers.filter(offer=>offer.dentist_id===d.id).map(offer=><div key={offer.id} className="mt-3 rounded-xl border border-rose-100 bg-rose-50/80 p-3"><div className="flex items-center gap-2 text-xs font-black text-rose-700"><span className="rounded-full bg-rose-600 px-2 py-1 text-white">عرض فعّال</span><span>{offer.service_name}</span></div><p className="mt-2 text-sm font-bold text-slate-700"><span className="line-through text-slate-400">{Number(offer.original_price).toFixed(2)} د.ل</span><b className="mr-2 text-rose-700">{Number(offer.offer_price).toFixed(2)} د.ل</b></p>{offer.description&&<p className="mt-1 text-xs text-slate-500">{offer.description}</p>}<p className="mt-1 text-[10px] text-slate-400">ينتهي {new Date(offer.ends_at).toLocaleDateString("ar-LY")}</p></div>)}{clinic?.is_active ? <Link to={"/clinic/"+clinic.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white transition hover:bg-teal-800">{t("عرض العيادة وطلب موعد","View clinic and request appointment")} <ArrowLeft size={15} className="mr-1 inline"/></Link> : <p className="mt-4 rounded-xl bg-amber-50 px-3 py-3 text-center text-xs font-bold text-amber-800">{t("العيادة غير متاحة للحجز مؤقتاً","Clinic temporarily unavailable for booking")}</p>}</div></article>;})}</div>}
        </section>

        <section id="clinic-search" className="mb-14 scroll-mt-28">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-extrabold text-teal-700">{t("أماكن الرعاية السنية","Dental-care facilities")}</p><h2 className="mt-1 text-2xl font-black text-slate-900">{t("العيادات والمستشفيات","Clinics & hospitals")}</h2></div><span className="rounded-full bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800">{t("دليل المنشآت المعتمدة","Verified facilities")}</span></div>
          <div className="mb-6"><p className="text-sm font-extrabold text-teal-700">{t("شبكة العيادات","Clinic network")}</p><h2 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">{t("العيادات المتاحة","Available clinics")}</h2><p className="mt-2 text-sm text-slate-500">{t("تعرّف على العيادات والأطباء المرتبطين بها.","Explore clinics and their associated dentists.")}</p></div>
          {loading ? <div className="rounded-3xl bg-white p-10 text-center text-slate-500">{t("جارٍ تحميل العيادات...","Loading clinics...")}</div> : filteredClinics.length===0 ? <div className="rounded-3xl border border-dashed bg-white p-10 text-center text-slate-500">{t("لا توجد عيادات مطابقة للبحث الحالي.","No clinics match your current search.")}</div> :
            <div className="grid gap-5 md:grid-cols-2">{filteredClinics.map(c=>{const docs=availableDentists.filter(d=>d.clinic_id===c.id);return <article key={c.id} className="overflow-hidden rounded-[1.8rem] border border-slate-200 bg-white shadow-lg"><div className="relative h-44 bg-gradient-to-br from-teal-100 to-cyan-50">{c.image_url?<img src={c.image_url} alt={c.name} loading="lazy" className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-6xl">🏥</div>}<span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-teal-800 shadow">{c.city}</span></div><div className="p-5"><h3 className="text-lg font-black text-slate-900">{c.name}</h3><p className="mt-2 text-xs font-bold text-teal-700">{t("تفاصيل الموقع تظهر بعد تأكيد الحجز عبر المنصة","Location details are shown after confirming an appointment through the platform")}</p>{c.description&&<p className="mt-3 text-sm leading-7 text-slate-600">{c.description}</p>}<p className="mt-4 text-sm font-bold text-teal-800">{docs.length} طبيب ضمن المنصة</p><Link to={"/clinic/"+c.id} className="mt-4 block rounded-xl bg-teal-700 py-3 text-center text-sm font-extrabold text-white hover:bg-teal-800">{t("عرض العيادة","View clinic")}</Link></div></article>;})}</div>}
        </section>

        <section className="mb-8 overflow-hidden rounded-[2rem] border border-teal-100 bg-white p-7 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-10">
          <div><p className="text-sm font-extrabold text-teal-700">{t("للأطباء وعيادات الأسنان","For dentists and dental clinics")}</p><h2 className="mt-2 text-2xl font-black text-slate-900">{t("انضم إلى شبكة Dental World","Join the Dental World network")}</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">{t("قدّم بياناتك المهنية واسم العيادة، وسيتولى فريق الإدارة مراجعة طلب الانضمام.","Submit your professional details and clinic name. Our team will review your application.")}</p></div>
          <Link to="/register-dentist" className="mt-5 inline-flex shrink-0 items-center justify-center rounded-xl bg-teal-700 px-7 py-3.5 text-sm font-black text-white shadow-lg transition hover:bg-teal-800 sm:mt-0">{t("تسجيل طبيب جديد","Register as a dentist")}</Link>
        </section>
      </main>
      <Link to="/oral-health-assistant" aria-label={t("افتح مساعد الأسنان الذكي","Open dental AI assistant")} title={t("مساعد الأسنان الذكي","Dental AI assistant")} className="fixed bottom-5 left-5 z-40 flex h-14 w-14 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-teal-500 to-teal-800 text-3xl text-white shadow-[0_12px_35px_rgba(4,90,95,0.35)] transition hover:-translate-y-1 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-teal-200 sm:bottom-7 sm:left-7">🦷<span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400"/></Link>
      <footer className="border-t border-teal-900/10 bg-[#062f32] px-5 py-9 text-center text-teal-100"><div className="text-2xl">🦷</div><b className="mt-2 block text-lg font-black text-white">Dental World · عالم طب الأسنان</b><p className="mt-2 text-xs text-teal-200">{t("منصة رقمية لتنظيم الوصول إلى خدمات طب الأسنان في ليبيا","A digital platform connecting people with dental services in Libya")}</p><div className="mt-5 flex justify-center"><LanguageSwitcher /></div><p className="mt-5 text-[11px] text-teal-300/70">© {new Date().getFullYear()} Dental World. جميع الحقوق محفوظة.</p><div className="mt-3 flex justify-center gap-5 text-xs font-semibold text-teal-200"><Link to="/legal/terms" className="underline underline-offset-4 hover:text-white">{t("شروط الاستخدام","Terms of Use")}</Link><Link to="/legal/privacy" className="underline underline-offset-4 hover:text-white">{t("سياسة الخصوصية","Privacy Policy")}</Link></div></footer>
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
      if (event === "SIGNED_IN") openPatientDashboard(session);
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

      <Suspense fallback={<div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-bold text-slate-600">جارٍ تحميل الصفحة...</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/oral-health-assistant" element={<OralHealthAssistant />} />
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
        
