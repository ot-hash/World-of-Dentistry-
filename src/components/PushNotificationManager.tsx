import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, Loader2, X } from "lucide-react";
import { supabase } from "../lib/supabase";

const VAPID_PUBLIC_KEY = "BH-tEQNAisTimEA2jDMxQu5mQmA1UrAn3sd67P0PdYrdp8T7GoKJBvIww8x5oxRaZsq40qMfwNHE1ICwAiRizd4";

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
}

export default function PushNotificationManager() {
  const [userId, setUserId] = useState("");
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [hidden, setHidden] = useState(false);

  const refreshSubscription = useCallback(async (currentUserId: string) => {
    if (!currentUserId || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setActive(false);
        return;
      }
      const currentKey = subscription.options.applicationServerKey;
      const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      const keyMatches = currentKey
        ? new Uint8Array(currentKey).length === expectedKey.length &&
          new Uint8Array(currentKey).every((value, index) => value === expectedKey[index])
        : false;
      if (!keyMatches) {
        setActive(false);
        return;
      }
      const { data, error } = await supabase
        .from("push_subscriptions")
        .select("id")
        .eq("user_id", currentUserId)
        .eq("endpoint", subscription.endpoint)
        .maybeSingle();
      setActive(!error && !!data);
    } catch {
      setActive(false);
    }
  }, []);

  useEffect(() => {
    const canPush = typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      window.isSecureContext;
    setSupported(canPush);
    if ("Notification" in window) setPermission(Notification.permission);

    let currentUserId = "";
    void supabase.auth.getSession().then(({ data }) => {
      currentUserId = data.session?.user.id || "";
      setUserId(currentUserId);
      if (currentUserId) void refreshSubscription(currentUserId);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      currentUserId = session?.user.id || "";
      setUserId(currentUserId);
      setActive(false);
      if (currentUserId) void refreshSubscription(currentUserId);
    });
    return () => listener.subscription.unsubscribe();
  }, [refreshSubscription]);

  async function enablePush() {
    if (!userId || busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (!supported) throw new Error("متصفحك لا يدعم إشعارات الهاتف أو أن الموقع ليس على اتصال آمن.");
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        throw new Error(result === "denied"
          ? "الإذن مرفوض من المتصفح. افتح إعدادات الموقع في Chrome واسمح بالإشعارات."
          : "لم تمنح الموقع إذن الإشعارات.");
      }

      const registration = await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        // Replace subscriptions created with an older VAPID public key.
        const existingKey = subscription.options.applicationServerKey;
        const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        const matches = existingKey
          ? new Uint8Array(existingKey).every((value, index) => value === expectedKey[index]) &&
            new Uint8Array(existingKey).length === expectedKey.length
          : false;
        if (!matches) {
          await supabase.from("push_subscriptions")
            .delete().eq("user_id", userId).eq("endpoint", subscription.endpoint);
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }

      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: userId,
        endpoint: subscription.endpoint,
        subscription: subscription.toJSON(),
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      if (error) throw error;

      setActive(true);
      setNotice("تم تفعيل إشعارات الهاتف بنجاح. سنرسل تنبيهاً عند وصول إشعار جديد.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر تفعيل الإشعارات. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    if (!userId || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const { error } = await supabase.from("push_subscriptions")
          .delete().eq("user_id", userId).eq("endpoint", subscription.endpoint);
        if (error) throw error;
        await subscription.unsubscribe();
      }
      setActive(false);
      setNotice("تم إيقاف إشعارات هذا الجهاز.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر إيقاف الإشعارات.");
    } finally {
      setBusy(false);
    }
  }

  if (!userId || !supported || hidden) return null;

  return (
    <aside dir="rtl" className="fixed bottom-4 left-3 z-[70] w-[340px] max-w-[calc(100vw_-_24px)] rounded-2xl border border-teal-100 bg-white p-3 shadow-2xl shadow-slate-900/15">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? "bg-emerald-50 text-emerald-700" : "bg-teal-50 text-teal-700"}`}>
          {active ? <CheckCircle2 size={21} /> : <Bell size={21} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <b className="text-sm text-slate-900">{active ? "إشعارات الهاتف مفعّلة" : "فعّل إشعارات الهاتف"}</b>
            <button type="button" onClick={() => setHidden(true)} aria-label="إخفاء" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={16}/></button>
          </div>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {active ? "ستصلك تنبيهات الحجوزات والرسائل المهمة على هذا الجهاز." : permission === "denied" ? "الإذن مرفوض. غيّره من إعدادات موقع Dental World في Chrome." : "استقبل تنبيهات الحجوزات والتحديثات حتى عندما لا تكون الصفحة مفتوحة."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {active ? (
              <button type="button" disabled={busy} onClick={disablePush} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin"/> : <BellOff size={14}/>} إيقاف هذا الجهاز
              </button>
            ) : (
              <button type="button" disabled={busy || permission === "denied"} onClick={enablePush} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3 py-2 text-xs font-extrabold text-white disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin"/> : <Bell size={14}/>} {busy ? "جارٍ التفعيل..." : "تفعيل الإشعارات"}
              </button>
            )}
          </div>
          {notice && <p role="status" className="mt-2 text-xs leading-5 text-teal-800">{notice}</p>}
        </div>
      </div>
    </aside>
  );
}
