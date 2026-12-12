import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

async function secretsMatch(expected: string, supplied: string) {
  if (!expected || !supplied) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
  ]);
  const aa = new Uint8Array(a);
  const bb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < aa.length; i += 1) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") || "";
  const suppliedSecret = req.headers.get("x-push-secret") || "";
  if (!(await secretsMatch(expectedSecret, suppliedSecret))) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublic = "BKSuT4IgE6cK-gyGpD19DKsJmyvZO4j72l4L04j9vXQcYGBbv8VXHywTux0wHssVlb_YlEro3T0ChM6pS0vFIUo";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "https://world-of-dentistry.vercel.app";
  if (!supabaseUrl || !serviceKey || !vapidPublic || !vapidPrivate) {
    return json({ error: "Push service is not configured" }, 503);
  }

  let notificationId = "";
  try {
    const body = await req.json();
    notificationId = typeof body?.notification_id === "string" ? body.notification_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return json({ error: "Invalid notification id" }, 400);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: notification, error: notificationError } = await admin
      .from("notifications")
      .select("id,user_id,title,message,type,appointment_id,metadata")
      .eq("id", notificationId)
      .maybeSingle();
    if (notificationError) throw notificationError;
    if (!notification) return json({ ok: true, skipped: "notification not found" });

    const { data: subscriptions, error: subscriptionError } = await admin
      .from("push_subscriptions")
      .select("id,endpoint,subscription")
      .eq("user_id", notification.user_id);
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length) return json({ ok: true, sent: 0 });

    const { data: profile } = await admin.from("profiles")
      .select("role,is_suspended").eq("id", notification.user_id).maybeSingle();
    if (profile?.is_suspended) return json({ ok: true, sent: 0, skipped: "account suspended" });

    let destination = "/";
    if (profile?.role === "admin") destination = "/admin";
    else if (profile?.role === "dentist") destination = "/dentist/schedule";
    else if (profile?.role === "patient") destination = "/appointments";
    if (notification.appointment_id && notification.type === "chat_message") {
      destination = "/chat/" + notification.appointment_id;
    }

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    const payload = JSON.stringify({
      title: notification.title || "Dental World",
      body: notification.message || "لديك إشعار جديد.",
      url: destination,
      tag: notification.id,
    });

    let sent = 0;
    let removed = 0;
    const results = await Promise.allSettled(subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, payload, { TTL: 60 * 60 * 12 });
        sent += 1;
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          const { error: deleteError } = await admin.from("push_subscriptions").delete().eq("id", row.id);
          if (!deleteError) removed += 1;
        } else {
          console.error("Push delivery failed", statusCode, String(error));
        }
      }
    }));

    const failed = results.filter((result) => result.status === "rejected").length;
    return json({ ok: true, sent, removed, failed });
  } catch (error) {
    console.error("send-web-push failed", notificationId, error);
    return json({ error: "Push delivery failed" }, 500);
  }
});
