import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { getAppAuthUrl, signUp, resendSignupConfirmation } from "../lib/auth";
import { supabase } from "../lib/supabase";
import LegalConsent from "../components/LegalConsent";
import { legalSignupMetadata, persistLegalAcceptance } from "../lib/legal";

function createDraftId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getDentistConfirmationRedirectUrl(draftId: string) {
  const url = new URL("/register-dentist", getAppAuthUrl());
  url.searchParams.set("resume", "confirmation");
  url.searchParams.set("draftId", draftId);
  return url.toString();
}

type DentistDraft = { name: string; specialty: string; customSpecialty: string; clinicName: string; clinicCity: string; bio: string; email: string; phone: string; planId?: string; paymentMethod?: string; paymentReference?: string };
type Plan = { id: string; name: string; duration_days: number; price_lyd: number; description: string | null };
type PaymentSettings = { bank_name: string | null; account_name: string | null; account_number: string | null; wallet_name: string | null; wallet_number: string | null; transfer_instructions: string | null };
const DRAFT_KEY = "dental-world-dentist-registration-draft";

function createReceiptId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0"));
    return `${hex.slice(0,4).join("")}-${hex.slice(4,6).join("")}-${hex.slice(6,8).join("")}-${hex.slice(8,10).join("")}-${hex.slice(10).join("")}`;
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readableError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object") {
    const value = error as Record<string, unknown>;
    const details = [value.message, value.error_description, value.details, value.hint, value.code]
      .filter(part => typeof part === "string" && part.trim())
      .join(" — ");
    if (details) return details;
  }
  if (typeof error === "string" && error.trim()) return error;
  return "تعذر تحديد تفاصيل الخطأ. أعد المحاولة بعد تحديث الصفحة.";
}

export default function DentistRegistration() {
  const { isArabic } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const resumeMode = new URLSearchParams(location.search).get("resume");
  const isEmailConfirmationReturn = resumeMode === "confirmation";
  // Restore saved form data only for the exact email-confirmation flow.
  // A rejected applicant starting over must receive a clean form.
  const shouldRestoreDraft = isEmailConfirmationReturn;
  const requestedDraftId = new URLSearchParams(location.search).get("draftId") || "";
  const [userId, setUserId] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [registrationDraftId, setRegistrationDraftId] = useState(requestedDraftId);
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [customSpecialty, setCustomSpecialty] = useState("");
  const [clinicName, setClinicName] = useState("");
  const [clinicCity, setClinicCity] = useState("");
  const [bio, setBio] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [applicationSubmitted, setApplicationSubmitted] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);
  const [planId, setPlanId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("تحويل مصرفي");
  const [paymentReference, setPaymentReference] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [existingApplicationStatus, setExistingApplicationStatus] = useState<string | null>(null);
  const [existingPaymentStatus, setExistingPaymentStatus] = useState<string | null>(null);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setTimeout(() => setResendCountdown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    let active = true;
    let restoredDraft: DentistDraft | null = null;
    let restoredDraftId = "";

    // Read only the exact pending registration referenced by the email link.
    // A single localStorage key may contain a previous doctor's draft.
    if (shouldRestoreDraft) {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as { savedAt?: number; draftId?: string; draft?: DentistDraft };
          if (parsed.draft && typeof parsed.savedAt === "number" &&
              Date.now() - parsed.savedAt <= 48 * 60 * 60 * 1000) {
            restoredDraft = parsed.draft;
            restoredDraftId = parsed.draftId || "";
          } else {
            localStorage.removeItem(DRAFT_KEY);
          }
        } catch {
          localStorage.removeItem(DRAFT_KEY);
        }
      }
    } else {
      // A normal visit to the registration page is always a fresh application.
      // Never let React state from a previous visit leak into a new registration.
      localStorage.removeItem(DRAFT_KEY);
      sessionStorage.removeItem(DRAFT_KEY);
      setRegistrationDraftId("");
      setName("");
      setSpecialty("");
      setCustomSpecialty("");
      setClinicName("");
      setClinicCity("");
      setBio("");
      setEmail("");
      setPhone("");
      setPassword("");
      setConfirmPassword("");
      setPlanId("");
      setPaymentMethod("تحويل مصرفي");
      setPaymentReference("");
      setReceiptFile(null);
      setProfilePhoto(null);
      setLegalAccepted(false);
      setConfirmationPending(false);
      setExistingAccount(false);
      setResendCountdown(0);
      setError("");
      setSuccess("");
      setApplicationSubmitted(false);
    }

    Promise.all([
      supabase.from("subscription_plans").select("id,name,duration_days,price_lyd,description").eq("is_active",true).order("duration_days"),
      supabase.from("dentist_payment_settings").select("bank_name,account_name,account_number,wallet_name,wallet_number,transfer_instructions").eq("id",true).maybeSingle()
    ]).then(([planResult,settingsResult]) => {
      if (!active) return;
      setPlans((planResult.data || []) as Plan[]);
      setPaymentSettings(settingsResult.data as PaymentSettings | null);
      setPlansLoading(false);
    });

    const restoreForAuthenticatedUser = async () => {
      const { data, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      const user = data.user;
      const confirmedEmail = user?.email?.trim().toLowerCase() || "";
      const metadataDraft = isEmailConfirmationReturn
        ? user?.user_metadata?.dentist_registration_draft as DentistDraft | undefined
        : undefined;
      const metadataDraftId = isEmailConfirmationReturn
        ? String(user?.user_metadata?.dentist_registration_draft_id || "")
        : "";

      const localEmailMatches = !!restoredDraft && !!confirmedEmail &&
        restoredDraft.email?.trim().toLowerCase() === confirmedEmail;
      const localIdMatches = !requestedDraftId || restoredDraftId === requestedDraftId;
      const localDraftMatches = localEmailMatches && localIdMatches;
      const metadataEmailMatches = !!metadataDraft && !!confirmedEmail &&
        metadataDraft.email?.trim().toLowerCase() === confirmedEmail;
      const metadataIdMatches = !!requestedDraftId && metadataDraftId === requestedDraftId;
      const metadataDraftMatches = metadataEmailMatches && metadataIdMatches;

      // Never fall back to another account's metadata when this browser has a
      // different pending local registration. A new confirmation must match
      // both the unique draft ID carried by the email link and the account email.
      const draft = shouldRestoreDraft
        ? (localDraftMatches ? restoredDraft : metadataDraftMatches ? metadataDraft : null)
        : null;

      if (shouldRestoreDraft && !draft) {
        setError(userError
          ? "تعذر التحقق من الحساب بعد تأكيد البريد. افتح رابط التأكيد مرة أخرى من الرسالة الأخيرة."
          : "لم نتمكن من مطابقة رابط التأكيد مع طلب الطبيب الحالي. لم نستخدم بيانات أي طبيب آخر؛ ارجع إلى جهاز التسجيل الأصلي أو ابدأ طلباً جديداً.");
        return;
      }

      if (draft && user) {
        const matchedDraftId = requestedDraftId || restoredDraftId || metadataDraftId;
        setRegistrationDraftId(matchedDraftId);
        setName(draft.name || "");
        setSpecialty(draft.specialty || "");
        setCustomSpecialty(draft.customSpecialty || "");
        setClinicName(draft.clinicName || "");
        setClinicCity(draft.clinicCity || "");
        setBio(draft.bio || "");
        setPlanId(draft.planId || "");
        setPaymentMethod(draft.paymentMethod || "تحويل مصرفي");
        setPaymentReference(draft.paymentReference || "");
        setEmail(draft.email || user.email || "");
        setPhone(draft.phone || "");
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), draftId: matchedDraftId, draft }));
        setSuccess("تم التحقق من بريدك واستعادة طلب التسجيل المرتبط بهذا الرابط. راجع بياناتك وأعد إرفاق إيصال التحويل ثم أرسل الطلب.");
      }

      // On an email-confirmation return, do not attach an unrelated existing
      // browser session to this registration if its draft could not be matched.
      if (user) {
        setUserId(user.id);
        setAccountEmail(user.email?.trim().toLowerCase() || "");
        setConfirmationPending(false);
        setExistingAccount(false);
        if (user.email) setEmail(value => value || user.email!);
        const {data: application} = await supabase.from("dentist_applications")
          .select("id,status").eq("user_id",user.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
        if (!active) return;
        setExistingApplicationStatus(application?.status || null);
        if (application?.status === "pending") {
          const {data: payment} = await supabase.from("subscription_payment_requests")
            .select("status").eq("application_id",application.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
          if (!active) return;
          setExistingPaymentStatus(payment?.status || null);
        }
      }
    };

    void restoreForAuthenticatedUser();
    return () => { active = false; };
  }, [isEmailConfirmationReturn, shouldRestoreDraft, location.search, location.key]);

  function saveDraft(draftId?: string) {
    const draft: DentistDraft = { name, specialty, customSpecialty, clinicName, clinicCity, bio, email, phone, planId, paymentMethod, paymentReference };
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), draftId: draftId || registrationDraftId || undefined, draft }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(""); setSuccess("");
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.replace(/[\s()-]/g, "").replace(/^00218/, "+218").replace(/^218/, "+218").replace(/^0(?=9\d{8}$)/, "+218");
    if (!legalAccepted) { setError("يجب الموافقة على شروط الاستخدام وسياسة الخصوصية قبل إرسال طلب التسجيل."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) { setError("يرجى إدخال بريد إلكتروني صحيح."); return; }
    if (!/^\+2189\d{8}$/.test(normalizedPhone)) { setError("يرجى إدخال رقم هاتف ليبي صحيح، مثل 0912345678."); return; }
    if (!userId && password.length < 8) { setError("كلمة المرور يجب ألا تقل عن 8 أحرف."); return; }
    if (!userId && password !== confirmPassword) { setError("كلمتا المرور غير متطابقتين. يرجى التأكد منهما."); return; }
    if (!name.trim() || !specialty) { setError("يرجى إدخال الاسم الكامل واختيار التخصص."); return; }
    if (specialty === "تخصص آخر" && !customSpecialty.trim()) { setError("يرجى كتابة اسم التخصص."); return; }
    if (!clinicName.trim() || !clinicCity.trim()) { setError("يرجى كتابة اسم العيادة والمدينة."); return; }
    if (!planId || !plans.some(p => p.id === planId)) { setError("اختر باقة اشتراك متاحة قبل إرسال الطلب."); return; }
    if (!receiptFile) { setError("يرجى إرفاق صورة أو PDF لإثبات التحويل."); return; }
    if (receiptFile.size > 5 * 1024 * 1024) { setError("حجم الإيصال يجب ألا يتجاوز 5 ميغابايت."); return; }
    if (!["image/jpeg","image/png","image/webp","application/pdf"].includes(receiptFile.type)) { setError("صيغة الإيصال المسموحة: JPG أو PNG أو WEBP أو PDF."); return; }

    if (userId && accountEmail && normalizedEmail !== accountEmail) {
      setError("البريد المدخل لا يطابق الحساب الذي سجلت الدخول به. سجّل الخروج أو استخدم الحساب المرتبط بهذا البريد حتى لا يُربط الطلب بطبيب آخر.");
      return;
    }
    if (existingApplicationStatus === "approved") { setError("تم اعتماد طلبك بالفعل. استخدم صفحة تسجيل الدخول للوصول إلى حساب الطبيب."); return; }
    if (existingApplicationStatus === "pending" && (existingPaymentStatus === "pending" || existingPaymentStatus === "approved")) {
      setError(existingPaymentStatus === "approved" ? "تم اعتماد الدفع بالفعل، وطلب الطبيب ينتظر اعتماد الإدارة." : "إيصال الدفع قيد المراجعة حالياً. انتظر قرار الإدارة قبل إرسال إيصال جديد.");
      return;
    }
    setBusy(true);
    let failedStep = "إنشاء حساب المستخدم";
    try {
      let activeUserId = userId;
      if (!activeUserId) {
        const pendingDraft: DentistDraft = {
          name, specialty, customSpecialty, clinicName, clinicCity, bio,
          email: normalizedEmail, phone: normalizedPhone, planId, paymentMethod, paymentReference,
        };
        const pendingDraftId = createDraftId();
        setRegistrationDraftId(pendingDraftId);
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), draftId: pendingDraftId, draft: pendingDraft }));
        const result = await signUp(normalizedEmail, password, name.trim(), normalizedPhone, {
          redirectTo: getDentistConfirmationRedirectUrl(pendingDraftId),
          metadata: {
            role: "dentist",
            ...legalSignupMetadata("dentist"),
            dentist_registration_draft: pendingDraft,
            dentist_registration_draft_id: pendingDraftId,
          },
        });
        if (!result.session || !result.user) {
          saveDraft(pendingDraftId);
          const alreadyRegistered = !!result.user && Array.isArray(result.user.identities) && result.user.identities.length === 0;
          if (alreadyRegistered) {
            setExistingAccount(true);
            setConfirmationPending(false);
            setSuccess("هذا البريد الإلكتروني مرتبط بحساب موجود بالفعل؛ لذلك لم يتم إنشاء حساب جديد ولم نرسل رسالة تأكيد جديدة. سجّل الدخول بالحساب السابق أو استخدم «نسيت كلمة المرور»، ثم ارجع إلى هذه الصفحة لإرسال طلب الطبيب. احتفظنا ببيانات الطلب على هذا الجهاز.");
            setBusy(false); return;
          }
          setConfirmationPending(true);
          setResendCountdown(60);
          setSuccess("تم إنشاء الحساب. أرسلنا طلب تأكيد البريد الإلكتروني؛ افحص الوارد والرسائل غير المرغوب فيها. يمكنك إعادة إرسال الرابط بعد انتهاء المؤقت. بعد تأكيد البريد ارجع إلى هذه الصفحة لإكمال طلب الطبيب.");
          setBusy(false); return;
        }
        activeUserId = result.user.id;
        setUserId(activeUserId);
        setAccountEmail(result.user.email?.trim().toLowerCase() || normalizedEmail);
      }
      failedStep = "حفظ موافقتك على الشروط وسياسة الخصوصية";
      await persistLegalAcceptance("dentist");
      failedStep = "إنشاء ملف العيادة";
      const { data: clinicId, error: clinicError } = await supabase.rpc("create_dentist_registration_clinic", {
        p_clinic_name: clinicName.trim(), p_city: clinicCity.trim(), p_phone: normalizedPhone
      });
      if (clinicError || !clinicId) throw clinicError || new Error("تعذر تجهيز ملف العيادة.");

      // The clinic RPC reuses this user's existing draft clinic, so retries do not
      // create duplicate clinics after a later upload/network failure.
      failedStep = "رفع إيصال الدفع";
      const extension = receiptFile.type === "application/pdf" ? "pdf" : receiptFile.type === "image/png" ? "png" : receiptFile.type === "image/webp" ? "webp" : "jpg";
      const receiptPath = `${clinicId}/${activeUserId}/${createReceiptId()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("subscription-receipts").upload(receiptPath, receiptFile, {
        contentType: receiptFile.type, upsert: false
      });
      if (uploadError) throw uploadError;

      // A profile photo is optional: a transient network/storage failure must
      // never block the dentist application or the required payment receipt.
      let profilePhotoPath: string | null = null;
      if (profilePhoto) {
        failedStep = "رفع الصورة الشخصية الاختيارية";
        try {
          const photoExt = profilePhoto.type === "image/png" ? "png" : profilePhoto.type === "image/webp" ? "webp" : "jpg";
          const candidatePhotoPath = `${activeUserId}/${createReceiptId()}.${photoExt}`;
          const { error: photoUploadError } = await supabase.storage.from("profile-photos").upload(candidatePhotoPath, profilePhoto, {
            contentType: profilePhoto.type, upsert: false
          });
          if (!photoUploadError) profilePhotoPath = candidatePhotoPath;
          // Ignore an optional photo upload error and continue without the photo.
        } catch {
          profilePhotoPath = null;
        }
      }

      failedStep = "التحقق الآمن من إيصال الدفع وإرسال طلب الطبيب";
      const { data: receiptResult, error: receiptError } = await supabase.functions.invoke("submit-payment-receipt", {
        body: {
          kind: "dentist",
          receipt_path: receiptPath,
          dentist: {
            clinic_id: clinicId, plan_id: planId, full_name: name.trim(),
            specialty: (specialty === "تخصص آخر" ? customSpecialty : specialty).trim(),
            clinic_name: clinicName.trim(), clinic_city: clinicCity.trim(), bio: bio.trim() || null,
            contact_email: normalizedEmail, contact_phone: normalizedPhone,
            payment_method: paymentMethod, payment_reference: paymentReference.trim() || null,
            profile_photo_path: profilePhotoPath
          }
        }
      });
      if (receiptError || !receiptResult?.success) {
        const response = (receiptError as { context?: Response } | null)?.context;
        let message = receiptError?.message || "تعذر التحقق من الإيصال.";
        if (response && typeof response.json === "function") {
          await supabase.storage.from("subscription-receipts").remove([receiptPath]);
          try { const detail = await response.json(); message = detail.message || detail.error || message; } catch { /* retain fallback */ }
        } else {
          message = "انقطع الاتصال قبل تأكيد نتيجة الطلب. احتفظنا بالإيصال لتجنب حذف ملف ربما تم ربطه بطلب. سجل الدخول وتحقق من حالة الطلب قبل إعادة الإرسال.";
        }
        throw new Error(message);
      }
      localStorage.removeItem(DRAFT_KEY);
      sessionStorage.removeItem(DRAFT_KEY);
      // Clear the temporary auth metadata only after the application is safely saved.
      void supabase.auth.updateUser({ data: { dentist_registration_draft: null } });
      setExistingApplicationStatus("pending"); setExistingPaymentStatus("pending");
      setApplicationSubmitted(true);
      navigate("/dentist/status", { replace: true });
    } catch (err) {
      setError(`تعذر إكمال التسجيل أثناء ${failedStep}: ${readableError(err)}`);
    } finally { setBusy(false); }
  }

  async function resendConfirmation() {
    if (!email.trim()) { setError("أدخل بريدك الإلكتروني أولاً."); return; }
    if (resendCountdown > 0 || resending) return;
    setResending(true); setError("");
    try {
      const resendDraftId = registrationDraftId || requestedDraftId || createDraftId();
      setRegistrationDraftId(resendDraftId);
      await resendSignupConfirmation(email, getDentistConfirmationRedirectUrl(resendDraftId));
      setResendCountdown(60);
      setSuccess("تم قبول طلب إعادة إرسال رسالة التأكيد. افحص الوارد والرسائل غير المرغوب فيها.");
    } catch (err) {
      setError("تعذرت إعادة إرسال رابط التأكيد: " + (err instanceof Error ? err.message : "حدث خطأ غير متوقع."));
    } finally { setResending(false); }
  }

  return (
    <main dir={isArabic ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 dentist-registration-page">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="mb-6 inline-flex rounded-xl border bg-white px-4 py-2 font-bold text-teal-800">← الرجوع للرئيسية</Link>
        <section className="overflow-hidden rounded-3xl border bg-white shadow-xl">
          <div className="bg-gradient-to-l from-[#073b3b] to-[#0e9189] p-8 text-white">
            <p className="text-sm font-bold text-teal-100">انضم إلى شبكة Dental World</p>
            <h1 className="mt-2 text-3xl font-black">سجّل كطبيب أسنان</h1>
            <p className="mt-3 text-sm leading-7 text-teal-50">أدخل بيانات حسابك وبياناتك المهنية. بعد إرسال الطلب ستتمكن الإدارة من مراجعة معلوماتك واعتماد حساب الطبيب.</p>
          </div>
          <form autoComplete="off" onSubmit={(event) => void submit(event)} className="space-y-5 p-6 sm:p-8">
            <h2 className="text-lg font-black text-teal-900">بيانات الحساب</h2>
            <label className="block text-sm font-bold">البريد الإلكتروني
              <input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border p-3 text-left" dir="ltr" autoComplete="email" placeholder="doctor@gmail.com"/>
            </label>
            <label className="block text-sm font-bold">رقم الهاتف
              <input required type="tel" dir="ltr" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-2 w-full rounded-xl border p-3 text-left" placeholder="0912345678"/>
              <span className="mt-1 block text-xs font-normal text-slate-500">رقم ليبي للتواصل معك، دون رمز تحقق حالياً.</span>
            </label>
            {!userId && <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold">كلمة المرور
                <span className="relative mt-2 block">
                  <input required type={showPassword ? "text" : "password"} minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 pl-12 text-left outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100" dir="ltr" placeholder="8 أحرف على الأقل"/>
                  <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={showPassword} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200 hover:text-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500">
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </span>
              </label>
              <label className="block text-sm font-bold">تأكيد كلمة المرور
                <span className="relative mt-2 block">
                  <input required type={showConfirmPassword ? "text" : "password"} minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 pl-12 text-left outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100" dir="ltr" placeholder="أعد كتابة كلمة المرور"/>
                  <button type="button" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? "إخفاء تأكيد كلمة المرور" : "إظهار تأكيد كلمة المرور"} aria-pressed={showConfirmPassword} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200 hover:text-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500">
                    {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </span>
                {confirmPassword && <span className={`mt-1 block text-xs font-semibold ${password === confirmPassword ? "text-emerald-700" : "text-rose-600"}`}>{password === confirmPassword ? "كلمتا المرور متطابقتان" : "كلمتا المرور غير متطابقتين"}</span>}
              </label>
            </div>}
            {userId && <p className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-xs leading-6 text-teal-900">تم العثور على جلسة حسابك. سيُربط طلب الطبيب بهذا الحساب، ولن نطلب كلمة المرور مرة أخرى.</p>}
            <div className="border-t pt-5">
              <h2 className="mb-4 text-lg font-black text-teal-900">البيانات المهنية</h2>
              <label className="block text-sm font-bold">الاسم الكامل
                <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="د. الاسم الكامل"/>
              </label>
              <label className="mt-4 block text-sm font-bold">التخصص
                <select required value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3">
                  <option value="">اختر التخصص</option><option>طبيب أسنان عام</option><option>علاج العصب</option><option>جراحة الفم والأسنان</option><option>أمراض اللثة</option><option>تقويم الأسنان</option><option>تركيبات وتجميل الأسنان</option><option>زراعة الأسنان</option><option>طب أسنان الأطفال</option><option>طب الفم</option><option>تخصص آخر</option>
                </select>
              </label>
              {specialty === "تخصص آخر" && <label className="mt-4 block text-sm font-bold">اكتب التخصص
                <input required maxLength={120} value={customSpecialty} onChange={(e) => setCustomSpecialty(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="اكتب التخصص الطبي"/>
              </label>}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold">اسم العيادة
                  <input required maxLength={120} value={clinicName} onChange={(e) => setClinicName(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="اكتب اسم العيادة"/>
                </label>
                <label className="block text-sm font-bold">مدينة العيادة
                  <input required maxLength={80} value={clinicCity} onChange={(e) => setClinicCity(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="مثال: مصراتة"/>
                </label>
              </div>
              <p className="mt-4 rounded-xl border border-teal-100 bg-teal-50 p-3 text-xs leading-6 text-teal-900">إذا كانت العيادة مسجلة بالفعل فستربط الإدارة طلبك بها. وإذا لم تكن موجودة، ستنشئها الإدارة وتراجعها قبل إظهارها للمرضى.</p>
              <label className="mt-4 block text-sm font-bold">الصورة الشخصية (اختياري)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const file=e.target.files?.[0]||null; if(file && (!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)){setError("الصورة الشخصية يجب أن تكون JPG أو PNG أو WEBP وبحجم لا يتجاوز 5 ميغابايت.");setProfilePhoto(null);return;} setError("");setProfilePhoto(file); }} className="mt-2 w-full rounded-xl border bg-white p-3 text-sm"/>
                <span className="mt-1 block text-xs font-normal text-slate-500">يمكنك إضافة صورتك الآن أو لاحقاً من إعدادات الملف الشخصي.</span>
              </label>
              <label className="mt-4 block text-sm font-bold">نبذة مهنية
                <textarea rows={4} maxLength={1000} value={bio} onChange={(e) => setBio(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="الخبرة والخدمات التي تقدمها (اختياري)"/>
              </label>
            </div>
            <div className="border-t pt-5">
              <h2 className="mb-2 text-lg font-black text-teal-900">باقة الاشتراك وإثبات الدفع</h2>
              <p className="mb-4 text-xs leading-6 text-slate-500">اختر مدة الاشتراك، ثم حوّل المبلغ حسب بيانات الإدارة وأرفق الإيصال. لن يُعرض طلب الطبيب للمراجعة إلا بعد إرسال إثبات الدفع.</p>
              {plansLoading ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">جارٍ تحميل الباقات...</p> : plans.length===0 ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">لا توجد باقات مفعّلة حالياً. ستظهر الباقات هنا بعد أن يضيف المدير باقتي 15 و30 يوماً ويحدد أسعارهما.</p> :
                <div className="grid gap-3 sm:grid-cols-2">{plans.map(plan=><label key={plan.id} className={`cursor-pointer rounded-2xl border p-4 transition ${planId===plan.id?"border-teal-500 bg-teal-50 ring-2 ring-teal-100":"border-slate-200 bg-white"}`}>
                  <span className="flex items-center justify-between gap-2"><b>{plan.name}</b><input type="radio" name="subscriptionPlan" checked={planId===plan.id} onChange={()=>setPlanId(plan.id)}/></span>
                  <span className="mt-2 block text-2xl font-black text-teal-800">{Number(plan.price_lyd).toLocaleString("ar-LY")} د.ل</span>
                  <span className="text-xs text-slate-500">{plan.duration_days} يوم · {plan.description||"اشتراك عيادة"}</span>
                </label>)}</div>}
              {(!paymentSettings || (!paymentSettings.account_number && !paymentSettings.wallet_number)) && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">لم تُدخل الإدارة بيانات التحويل بعد. سيُفتح التسجيل المدفوع فور إضافة رقم حساب مصرفي أو محفظة من لوحة تحكم المدير.</p>}
              {paymentSettings && <details className="dw-payment-details mt-4 overflow-hidden rounded-2xl border border-teal-200 bg-teal-50/60">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 text-sm font-black text-teal-900 transition hover:bg-teal-50">
                  <span className="flex items-center gap-2"><span aria-hidden="true">🏦</span>{isArabic ? "عرض بيانات التحويل البنكي والمحفظة" : "View bank transfer and wallet details"}</span>
                  <span className="dw-payment-chevron text-lg" aria-hidden="true">⌄</span>
                </summary>
                <div className="border-t border-teal-100 px-4 pb-4 pt-3">
                  <b className="text-sm text-teal-900">{isArabic ? "بيانات التحويل المعتمدة" : "Approved payment details"}</b>
                  <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    {paymentSettings.bank_name&&<p><span className="text-slate-500">{isArabic ? "المصرف:" : "Bank:"}</span> <b>{paymentSettings.bank_name}</b></p>}
                    {paymentSettings.account_name&&<p><span className="text-slate-500">{isArabic ? "اسم صاحب الحساب:" : "Account holder:"}</span> <b>{paymentSettings.account_name}</b></p>}
                    {paymentSettings.account_number&&<p><span className="text-slate-500">{isArabic ? "رقم الحساب:" : "Account number:"}</span> <b dir="ltr">{paymentSettings.account_number}</b></p>}
                    {paymentSettings.wallet_name&&<p><span className="text-slate-500">{isArabic ? "المحفظة:" : "Wallet:"}</span> <b>{paymentSettings.wallet_name}</b></p>}
                    {paymentSettings.wallet_number&&<p><span className="text-slate-500">{isArabic ? "رقم المحفظة:" : "Wallet number:"}</span> <b dir="ltr">{paymentSettings.wallet_number}</b></p>}
                  </div>
                  {paymentSettings.transfer_instructions&&<p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-slate-600">{paymentSettings.transfer_instructions}</p>}
                </div>
              </details>}
              {existingApplicationStatus==="pending"&&<p className={`mt-4 rounded-xl border p-3 text-sm leading-6 ${existingPaymentStatus==="rejected"?"border-rose-200 bg-rose-50 text-rose-800":"border-amber-200 bg-amber-50 text-amber-900"}`}>{existingPaymentStatus==="approved"?"تم اعتماد الدفع، وطلبك الآن بانتظار مراجعة واعتماد الإدارة.":existingPaymentStatus==="pending"?"تم استلام طلبك وإيصال الدفع، وهما قيد المراجعة حالياً.":existingPaymentStatus==="rejected"?"تم رفض إيصال الدفع السابق. يمكنك اختيار باقة وإرفاق إيصال جديد لإعادة الإرسال.":"طلب الطبيب قيد المراجعة."}</p>}
              {existingApplicationStatus==="approved"&&<p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">تم اعتماد حساب الطبيب. انتقل إلى تسجيل الدخول للوصول إلى لوحة الطبيب.</p>}
              <label className="mt-4 block text-sm font-bold">طريقة الدفع
                <select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3"><option>تحويل مصرفي</option><option>إيداع نقدي</option><option>محفظة إلكترونية</option><option>طريقة أخرى</option></select>
              </label>
              <label className="mt-4 block text-sm font-bold">رقم الحوالة أو مرجع العملية (اختياري)
                <input maxLength={120} value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="رقم الإيصال أو مرجع التحويل"/>
              </label>
              <label className="mt-4 block text-sm font-bold">إرفاق إثبات الدفع
                <input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setReceiptFile(e.target.files?.[0]||null)} className="mt-2 w-full rounded-xl border bg-white p-3 text-sm"/>
                <span className="mt-1 block text-xs font-normal text-slate-500">JPG أو PNG أو WEBP أو PDF، بحد أقصى 5 ميغابايت.</span>
              </label>
            </div>
            <LegalConsent checked={legalAccepted} onChange={setLegalAccepted} subject="dentist" />
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            {success && <p role="status" className={`rounded-xl border p-3 text-sm leading-7 ${applicationSubmitted ? "border-orange-300 bg-orange-50 text-orange-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}><span className="mb-1 block font-black">{applicationSubmitted ? "🟠 طلبك قيد المراجعة" : "تنبيه بخصوص التسجيل"}</span>{success}</p>}
            {existingAccount && <Link to="/login" state={{ from: "/register-dentist" }} className="block w-full rounded-xl bg-teal-700 py-3 text-center font-extrabold text-white shadow-sm transition hover:bg-teal-800">تسجيل الدخول بالحساب الموجود</Link>}
            {confirmationPending && <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-3"><button type="button" disabled={resending || resendCountdown > 0} onClick={() => void resendConfirmation()} className="w-full rounded-xl border border-teal-300 bg-white py-3 font-extrabold text-teal-800 shadow-sm transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50">{resending ? "جارٍ إرسال طلب التأكيد..." : resendCountdown > 0 ? `إعادة إرسال رسالة التأكيد بعد ${resendCountdown} ثانية` : "إعادة إرسال رابط تأكيد البريد"}</button><p className="text-center text-xs leading-5 text-teal-800">يمكن إعادة الإرسال بعد دقيقة، وبحد أقصى 5 رسائل خلال 24 ساعة لهذا البريد. وحد التسجيل منفصل عن حد استعادة كلمة المرور.</p></div>}
            <button disabled={!legalAccepted || busy || applicationSubmitted || existingApplicationStatus==="approved" || (existingApplicationStatus==="pending" && (existingPaymentStatus==="pending" || existingPaymentStatus==="approved")) || plansLoading || plans.length===0 || !planId || !receiptFile || !paymentSettings || (!paymentSettings.account_number && !paymentSettings.wallet_number)} className="w-full rounded-xl bg-teal-700 py-3.5 font-black text-white disabled:opacity-50">{busy ? "جارٍ حفظ الطلب وإثبات الدفع..." : applicationSubmitted ? "تم إرسال الطلب" : userId ? "إرسال طلب الطبيب وإثبات الدفع" : "إنشاء الحساب والمتابعة"}</button>
            {!userId && <p className="text-center text-xs text-slate-500">لديك حساب بالفعل؟ <Link to="/login" state={{ from: "/register-dentist" }} className="font-bold text-teal-700">سجّل الدخول لإكمال الطلب</Link></p>}
          </form>
        </section>
      </div>
    </main>
  );
}
