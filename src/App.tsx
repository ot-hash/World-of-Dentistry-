import { useState } from "react";

type Language = "ar" | "en";

export default function App() {
  const [language, setLanguage] = useState<Language>("ar");
  const [page, setPage] = useState("home");

  const isArabic = language === "ar";

  const text = {
    home: isArabic ? "الرئيسية" : "Home",
    clinics: isArabic ? "العيادات والأطباء" : "Clinics & Doctors",
    appointments: isArabic ? "حجوزاتي" : "My Appointments",
    support: isArabic ? "الدعم والمساعدة" : "Support",
    welcome: isArabic ? "مرحباً بك في عالم طب الأسنان" : "Welcome to Dental World",
    description: isArabic
      ? "منصة تجمع المرضى بأفضل أطباء وعيادات الأسنان، وتسهل عليك البحث وحجز المواعيد."
      : "A platform connecting patients with dental clinics and dentists, making it easier to search and book appointments.",
    search: isArabic ? "ابحث عن طبيب أو عيادة" : "Find a dentist or clinic",
    book: isArabic ? "احجز موعدك" : "Book an appointment",
    explore: isArabic ? "استكشف العيادات" : "Explore Clinics",
    features: isArabic ? "خدمات عالم طب الأسنان" : "Dental World Services",
    f1: isArabic ? "البحث عن الأطباء" : "Find Dentists",
    f2: isArabic ? "حجز المواعيد" : "Book Appointments",
    f3: isArabic ? "تقييم العيادات" : "Clinic Reviews",
    f4: isArabic ? "الدعم والمساعدة" : "Help & Support",
  };

  return (
    <div
      dir={isArabic ? "rtl" : "ltr"}
      className="min-h-screen bg-slate-50 text-slate-800"
    >
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-5 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-teal-700">Dental World</h1>
            <p className="text-xs text-slate-500">
              {isArabic ? "عالم طب الأسنان" : "World of Dentistry"}
            </p>
          </div>

          <button
            onClick={() => setLanguage(isArabic ? "en" : "ar")}
            className="rounded-full border px-4 py-2 text-sm font-semibold hover:bg-slate-100"
          >
            {isArabic ? "English" : "العربية"}
          </button>
        </div>
      </header>

      <nav className="bg-white">
        <div className="max-w-6xl mx-auto px-5 py-3 flex flex-wrap gap-5 text-sm">
          <button onClick={() => setPage("home")}>{text.home}</button>
          <button onClick={() => setPage("clinics")}>{text.clinics}</button>
          <button onClick={() => setPage("appointments")}>{text.appointments}</button>
          <button onClick={() => setPage("support")}>{text.support}</button>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-5 py-12">
        {page === "home" && (
          <>
            <section className="rounded-3xl bg-gradient-to-l from-teal-800 to-cyan-600 p-8 md:p-14 text-white">
              <p className="text-teal-100 mb-3 font-semibold">
                DENTAL WORLD · LIBYA
              </p>
              <h2 className="text-3xl md:text-5xl font-bold leading-tight mb-5">
                {text.welcome}
              </h2>
              <p className="max-w-2xl text-teal-50 leading-8 mb-8">
                {text.description}
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => setPage("appointments")}
                  className="bg-white text-teal-800 rounded-xl px-6 py-3 font-bold"
                >
                  {text.book}
                </button>
                <button
                  onClick={() => setPage("clinics")}
                  className="border border-white/60 rounded-xl px-6 py-3 font-bold"
                >
                  {text.explore}
                </button>
              </div>
            </section>

            <section className="mt-12">
              <h2 className="text-2xl font-bold mb-6">{text.features}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[text.f1, text.f2, text.f3, text.f4].map((feature) => (
                  <div
                    key={feature}
                    className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm"
                  >
                    <div className="text-2xl mb-4">✦</div>
                    <h3 className="font-bold">{feature}</h3>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {page === "clinics" && (
          <section className="bg-white rounded-2xl p-8 border">
            <h2 className="text-2xl font-bold mb-3">{text.clinics}</h2>
            <p className="text-slate-500">
              {isArabic
                ? "سيظهر هنا دليل العيادات والأطباء بعد ربط قاعدة البيانات."
                : "The clinic and dentist directory will appear here after connecting the database."}
            </p>
          </section>
        )}

        {page === "appointments" && (
          <section className="bg-white rounded-2xl p-8 border">
            <h2 className="text-2xl font-bold mb-3">{text.appointments}</h2>
            <p className="text-slate-500">
              {isArabic
                ? "سيكون بإمكانك حجز ومتابعة مواعيدك بعد تفعيل الحسابات."
                : "You will be able to book and manage appointments after account setup."}
            </p>
          </section>
        )}

        {page === "support" && (
          <section className="bg-white rounded-2xl p-8 border">
            <h2 className="text-2xl font-bold mb-3">{text.support}</h2>
            <p className="text-slate-500">
              {isArabic
                ? "فريق الدعم سيكون متاحاً لمساعدتك."
                : "Our support team will be available to help you."}
            </p>
          </section>
        )}
      </main>

      <footer className="text-center text-sm text-slate-500 py-8">
        © {new Date().getFullYear()} Dental World
      </footer>
    </div>
  );
        }
