import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import { useState } from "react";

function Home() {
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const ar = language === "ar";

  return (
    <div dir={ar ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-white border-b p-5">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-teal-700">Dental World</h1>
            <p className="text-xs text-slate-500">عالم طب الأسنان</p>
          </div>
          <button
            onClick={() => setLanguage(ar ? "en" : "ar")}
            className="border rounded-xl px-4 py-2"
          >
            {ar ? "English" : "العربية"}
          </button>
        </div>
      </header>

      <nav className="bg-white border-b p-4">
        <div className="max-w-6xl mx-auto flex flex-wrap gap-5">
          <a href="/" className="font-semibold">{ar ? "الرئيسية" : "Home"}</a>
          <a href="/login" className="font-semibold">{ar ? "تسجيل الدخول" : "Login"}</a>
          <a href="/appointments" className="font-semibold">{ar ? "حجوزاتي" : "Appointments"}</a>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-5 py-12">
        <section className="rounded-3xl bg-gradient-to-l from-teal-800 to-cyan-600 p-8 md:p-14 text-white">
          <p className="text-teal-100 mb-3">DENTAL WORLD · LIBYA</p>
          <h2 className="text-3xl md:text-5xl font-bold mb-5">
            {ar ? "مرحباً بك في عالم طب الأسنان" : "Welcome to Dental World"}
          </h2>
          <p className="max-w-2xl leading-8 mb-8">
            {ar
              ? "منصة تجمع المرضى بأطباء وعيادات الأسنان وتسهل البحث وحجز المواعيد."
              : "A platform connecting patients with dental clinics and dentists."}
          </p>
          <a href="/login" className="inline-block bg-white text-teal-800 rounded-xl px-6 py-3 font-bold">
            {ar ? "ابدأ الآن" : "Get Started"}
          </a>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-bold mb-6">
            {ar ? "خدمات عالم طب الأسنان" : "Our Services"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {(ar
              ? ["البحث عن الأطباء", "حجز المواعيد", "تقييم العيادات", "الدعم والمساعدة"]
              : ["Find Dentists", "Book Appointments", "Clinic Reviews", "Support"]
            ).map((item) => (
              <div key={item} className="bg-white rounded-2xl p-6 border shadow-sm">
                <div className="text-2xl mb-3">✦</div>
                <h3 className="font-bold">{item}</h3>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="text-center text-slate-500 py-8">
        © {new Date().getFullYear()} Dental World
      </footer>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/appointments"
          element={
            <ProtectedRoute>
              <div className="p-8 text-center">صفحة حجوزات المريض قيد التطوير</div>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
