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

type Props = { inMenu?: boolean };

export default function PushNotificationManager({ inMenu = false }: Props) {
  const [userId, setUserId] = useState("");
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);

  const refreshSubscription = useCallback(async (currentUserId: string) => {
    if (!currentUserId || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (localStorage.getItem("dw-push-disabled-" + currentUserId) === "1") { setActive(false); return; }
    try {
      const registration = await navigator.serviceWorker.getRegistration("/") ||
        await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) { setActive(false); return; }

      const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      const currentKey = subscription.options.applicationServerKey;
      const keyMatches = !!currentKey && new Uint8Array(currentKey).length === expectedKey.length &&
        new Uint8Array(currentKey).every((value, index) => value === expectedKey[index]);
      let createdFreshSubscription = false;

      if (!keyMatches) {
        const oldEndpoint = subscription.endpoint;
        const { error: deleteError } = await supabase.from("push_subscriptions").delete()
          .eq("user_id", currentUserId).eq("endpoint", oldEndpoint);
        if (deleteError) throw deleteError;
        await subscription.unsubscribe();
        if (Notification.permission !== "granted") { setActive(false); return; }
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKey,
        });
        createdFreshSubscription = true;
      }

      if (!createdFreshSubscription) {
        const { data: ownRow, error: ownError } = await supabase.from("push_subscriptions").select("id")
          .eq("user_id", currentUserId).eq("endpoint", subscription.endpoint).maybeSingle();
        if (ownError) throw ownError;
        if (!ownRow) {
          const { data: endpointInUse, error: endpointError } = await supabase.rpc(
            "push_endpoint_has_recipients", { p_endpoint: subscription.endpoint },
          );
          if (endpointError) throw endpointError;
          if (endpointInUse !== true) {
            await subscription.unsubscribe();
            if (Notification.permission !== "granted") { setActive(false); return; }
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: expectedKey,
            });
          }
        }
      }

      const { error: saveError } = await supabase.from("push_subscriptions").upsert({
        user_id: currentUserId,
        endpoint: subscription.endpoint,
        subscription: subscription.toJSON(),
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,endpoint" });
      if (saveError) throw saveError;
      setActive(true);
    } catch { setActive(false); }
  }, []);

  useEffect(() => {
    const canPush = typeof window !== "undefined" && "Notification" in window &&
      "serviceWorker" in navigator && "PushManager" in window && window.isSecureContext;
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
    setBusy(true); setNotice("");
    try {
      if (!supported) throw new Error("متصفحك لا يدعم إشعارات الهاتف أو أن الموقع ليس على اتصال آمن.");
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") throw new Error(result === "denied"
        ? "الإذن مرفوض من المتصفح. اسمح بالإشعارات من إعدادات موقع Dental World في Chrome."
        : "لم تمنح الموقع إذن الإشعارات.");
      const registration = await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      let createdFreshSubscription = false;
      const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      if (subscription) {
        const existingKey = subscription.options.applicationServerKey;
        const matches = !!existingKey && new Uint8Array(existingKey).length === expectedKey.length &&
          new Uint8Array(existingKey).every((value, index) => value === expectedKey[index]);
        if (!matches) {
          const { error: deleteError } = await supabase.from("push_subscriptions").delete()
            .eq("user_id", userId).eq("endpoint", subscription.endpoint);
          if (deleteError) throw deleteError;
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: expectedKey,
        });
        createdFreshSubscription = true;
      }
      if (!createdFreshSubscription) {
        const { data: endpointInUse, error: endpointError } = await supabase.rpc(
          "push_endpoint_has_recipients", { p_endpoint: subscription.endpoint },
        );
        if (endpointError) throw endpointError;
        if (endpointInUse !== true) {
          await subscription.unsubscribe();
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true, applicationServerKey: expectedKey,
          });
        }
      }
      localStorage.removeItem("dw-push-disabled-" + userId);
      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: userId, endpoint: subscription.endpoint, subscription: subscription.toJSON(),
        user_agent: navigator.userAgent, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,endpoint" });
      if (error) throw error;
      setActive(true);
      setNotice("تم تفعيل إشعارات الهاتف لهذا الحساب والجهاز. سيبقى الخيار متاحاً هنا لتغيير الإعداد لاحقاً.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر تفعيل الإشعارات. حاول مرة أخرى.");
    } finally { setBusy(false); }
  }

  async function disablePush() {
    if (!userId || busy) return;
    setBusy(true); setNotice("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const { error } = await supabase.from("push_subscriptions").delete()
          .eq("user_id", userId).eq("endpoint", subscription.endpoint);
        if (error) throw error;
      }
      localStorage.setItem("dw-push-disabled-" + userId, "1");
      setActive(false);
      setNotice("تم إيقاف إشعارات هذا الجهاز.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر إيقاف الإشعارات.");
    } finally { setBusy(false); }
  }

  if (!inMenu || !userId) return null;

  return <>
    <button type="button" onClick={() => { setOpen(true); setNotice(""); if ("Notification" in window) setPermission(Notification.permission); void refreshSubscription(userId); }}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-slate-700 hover:bg-teal-50">
      {active ? <CheckCircle2 size={17} className="text-emerald-600"/> : <Bell size={17}/>}
      <span className="flex-1 text-right">إشعارات الهاتف</span>
      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{active ? "مفعّلة" : "الإعدادات"}</span>
    </button>
    {open && <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/55 p-4" role="dialog" aria-modal="true" aria-labelledby="push-settings-title">
      <section dir="rtl" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3"><span className={`flex h-11 w-11 items-center justify-center rounded-xl ${active ? "bg-emerald-50 text-emerald-700" : "bg-teal-50 text-teal-700"}`}>{active ? <CheckCircle2 size={22}/> : <Bell size={22}/>}</span>
            <div><h2 id="push-settings-title" className="font-black text-slate-900">إعدادات إشعارات الهاتف</h2><p className="mt-1 text-xs text-slate-500">{active ? "الإشعارات مفعّلة على هذا الجهاز" : "تحكم في استقبال التنبيهات"}</p></div>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={19}/></button>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-7 text-slate-700">
          <p><b>حالة المتصفح:</b> {permission === "granted" ? "تم السماح بالإشعارات" : permission === "denied" ? "الإذن مرفوض من إعدادات Chrome" : "لم يُطلب الإذن بعد"}</p>
          <p><b>حالة هذا الجهاز:</b> {active ? "مسجل لاستقبال الإشعارات" : "غير مسجل حالياً"}</p>
          {!supported && <p className="mt-2 text-rose-700">هذا المتصفح أو الاتصال الحالي لا يدعم إشعارات الهاتف.</p>}
          {permission === "denied" && <p className="mt-2 text-amber-800">افتح إعدادات الموقع في Chrome واسمح بالإشعارات، ثم ارجع إلى هذا الخيار.</p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {active ? <button type="button" disabled={busy} onClick={() => void disablePush()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 text-sm font-bold text-rose-700 disabled:opacity-50">{busy ? <Loader2 size={16} className="animate-spin"/> : <BellOff size={16}/>} إيقاف هذا الجهاز</button>
            : <button type="button" disabled={busy || !supported || permission === "denied"} onClick={() => void enablePush()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? <Loader2 size={16} className="animate-spin"/> : <Bell size={16}/>} {busy ? "جارٍ التفعيل..." : "تفعيل الإشعارات"}</button>}
          <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600">إغلاق</button>
        </div>
        {notice && <p role="status" className="mt-4 rounded-xl bg-teal-50 p-3 text-xs leading-6 text-teal-900">{notice}</p>}
        <p className="mt-3 text-[11px] leading-5 text-slate-400">يبقى هذا الخيار في قائمة الثلاث نقاط. يمكنك العودة إليه في أي وقت، حتى إذا لم يكن حساب الطبيب معتمداً بعد. صوت التنبيه يعتمد على إعدادات الهاتف والمتصفح.</p>
      </section>
    </div>}
  </>;
}
