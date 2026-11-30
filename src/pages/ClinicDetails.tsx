import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";

type Clinic = {
  id: string;
  name: string;
  city: string;
  address: string;
  description: string;
  phone: string;
  image_url: string | null;
};

type Dentist = {
  id: string;
  full_name: string;
  specialty: string;
  bio: string;
  image_url: string | null;
};

export default function ClinicDetails() {
  const { id } = useParams();
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadClinic() {
      if (!id) {
        setError("رابط العيادة غير صحيح");
        setLoading(false);
        return;
      }

      const [clinicResult, dentistResult] = await Promise.all([
        supabase
          .from("clinics")
          .select("id,name,city,address,description,phone,image_url")
          .eq("id", id)
          .eq("is_active", true)
          .maybeSingle(),

        supabase
          .from("dentists")
          .select("id,full_name,specialty,bio,image_url")
          .eq("clinic_id", id)
          .eq("is_approved", true),
      ]);

      if (clinicResult.error || dentistResult.error) {
        setError("تعذر تحميل معلومات العيادة. حاول مرة أخرى.");
      } else if (!clinicResult.data) {
        setError("العيادة غير موجودة أو غير متاحة حالياً.");
      } else {
        setClinic(clinicResult.data as Clinic);
        setDentists((dentistResult.data || []) as Dentist[]);
      }

      setLoading(false);
    }

    loadClinic();
  }, [id]);

  if (loading) {
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center">
        جاري تحميل معلومات العيادة...
      </div>
    );
  }

  if (error || !clinic) {
    return (
      <main dir="rtl" className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-3xl mx-auto bg-white rounded-2xl p-8 text-center">
          <p className="text-red-600 mb-5">
            {error || "تعذر العثور على العيادة"}
          </p>
          <Link to="/" className="text-teal-700 font-bold">
            العودة إلى الرئيسية
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-white border-b">
        <div className="max-w-5xl mx-auto px-5 py-4 flex justify-between items-center">
          <Link to="/" className="font-extrabold text-teal-700 text-xl">
            🦷 Dental World
          </Link>
          <Link to="/" className="text-sm text-slate-600 font-bold">
            العودة للعيادات
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-5 py-8">
        <section className="bg-white rounded-3xl overflow-hidden border shadow-sm">
          {clinic.image_url ? (
            <img
              src={clinic.image_url}
              alt={clinic.name}
              className="w-full h-64 md:h-80 object-cover"
            />
          ) : (
            <div className="h-56 md:h-72 bg-teal-50 flex items-center justify-center text-8xl">
              🏥
            </div>
          )}

          <div className="p-6 md:p-9">
            <p className="text-teal-700 font-bold mb-2">
              📍 {clinic.city}
            </p>

            <h1 className="text-3xl md:text-4xl font-extrabold mb-5">
              {clinic.name}
            </h1>

            {clinic.address && (
              <p className="text-slate-600 mb-3">
                <strong>العنوان:</strong> {clinic.address}
              </p>
            )}

            {clinic.description && (
              <p className="text-slate-600 leading-8">
                {clinic.description}
              </p>
            )}

            {clinic.phone && (
              <a
                href={`tel:${clinic.phone}`}
                className="inline-flex mt-6 bg-teal-700 hover:bg-teal-800 text-white rounded-xl px-6 py-3 font-bold"
              >
                ☎ الاتصال بالعيادة
              </a>
            )}
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-6">
            <h2 className="text-2xl font-extrabold">أطباء العيادة</h2>
            <p className="text-slate-500 mt-2">
              الأطباء المعتمدون لدى هذه العيادة
            </p>
          </div>

          {dentists.length === 0 ? (
            <div className="bg-white border rounded-2xl p-8 text-center text-slate-500">
              لا يوجد أطباء معتمدون مسجلون في هذه العيادة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {dentists.map((dentist) => (
                <article
                  key={dentist.id}
                  className="bg-white border rounded-2xl p-5 flex gap-4 items-start"
                >
                  {dentist.image_url ? (
                    <img
                      src={dentist.image_url}
                      alt={dentist.full_name}
                      className="w-20 h-20 rounded-2xl object-cover"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-teal-50 flex items-center justify-center text-4xl">
                      👨‍⚕️
                    </div>
                  )}

                  <div>
                    <h3 className="font-extrabold text-lg">
                      {dentist.full_name}
                    </h3>
                    <p className="text-teal-700 font-semibold mt-1">
                      {dentist.specialty || "طبيب أسنان"}
                    </p>
                    {dentist.bio && (
                      <p className="text-sm text-slate-500 mt-2 leading-6">
                        {dentist.bio}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <footer className="bg-slate-900 text-slate-300 text-center py-7 mt-16">
        © {new Date().getFullYear()} Dental World – عالم طب الأسنان
      </footer>
    </main>
  );
            }
