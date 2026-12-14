import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

function notificationDestination(role: string, notification: any): string {
  const type = String(notification.type || "");
  const appointmentId = typeof notification.appointment_id === "string" ? notification.appointment_id : "";
  const metadata = notification.metadata && typeof notification.metadata === "object" ? notification.metadata : {};
  const ticketId = typeof metadata.ticket_id === "string" ? metadata.ticket_id : "";
  const applicationId = typeof metadata.application_id === "string" ? metadata.application_id : "";

  if (role === "admin") {
    if (type.startsWith("support_ticket")) {
      return "/admin?section=support" + (ticketId ? "&ticket_id=" + encodeURIComponent(ticketId) : "");
    }
    if (type === "dentist_application_new") {
      return "/admin?section=applications" + (applicationId ? "&application_id=" + encodeURIComponent(applicationId) : "");
    }
    if (type.startsWith("subscription_")) return "/admin?section=subscriptions";
    if (appointmentId) return "/admin?section=appointments&appointment_id=" + encodeURIComponent(appointmentId);
    return "/admin";
  }

  if (type.startsWith("subscription_")) return "/clinic-portal";
  if (type.startsWith("dentist_application_")) {
    return role === "dentist" ? "/dentist/schedule" : "/dentist/status";
  }

  if (type === "chat_message" && appointmentId) {
    return "/chat/" + encodeURIComponent(appointmentId);
  }

  if (type.startsWith("support_ticket")) {
    const base = role === "dentist" ? "/dentist/schedule" : "/appointments";
    return base + "?section=support" + (ticketId ? "&ticket_id=" + encodeURIComponent(ticketId) : "");
  }

  if (role === "dentist") {
    return "/dentist/schedule" + (appointmentId ? "#appointment-" + encodeURIComponent(appointmentId) : "");
  }

  if (role === "patient") {
    return "/appointments" + (appointmentId ? "#appointment-" + encodeURIComponent(appointmentId) : "");
  }

  return "/";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublic = "BH-tEQNAisTimEA2jDMxQu5mQmA1UrAn3sd67P0PdYrdp8T7GoKJBvIww8x5oxRaZsq40qMfwNHE1ICwAiRizd4";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "https://world-of-dentistry.vercel.app";
  const missingConfig = [
    !supabaseUrl ? "SUPABASE_URL" : null,
    !serviceKey ? "SUPABASE_SERVICE_ROLE_KEY" : null,
    !vapidPrivate ? "VAPID_PRIVATE_KEY" : null,
  ].filter(Boolean);
  if (missingConfig.length) {
    console.error("Push service configuration missing", missingConfig);
    return json({ error: "Push service is not configured", missing: missingConfig }, 503);
  }

  const admin = createClient(supabaseUrl!, serviceKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const suppliedSecret = req.headers.get("x-push-secret") || "";
  const { data: authorized, error: authError } = await admin.rpc(
    "verify_push_webhook_secret",
    { p_secret: suppliedSecret },
  );
  if (authError || authorized !== true) return json({ error: "Unauthorized" }, 401);

  let notificationId = "";
  try {
    const body = await req.json();
    notificationId = typeof body?.notification_id === "string" ? body.notification_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return json({ error: "Invalid notification id" }, 400);

    const { data: notification, error: notificationError } = await admin
      .from("notifications")
      .select("id,user_id,title,message,type,appointment_id,metadata")
      .eq("id", notificationId)
      .maybeSingle();
    if (notificationError) throw notificationError;
    if (!notification) return json({ ok: true, skipped: "notification not found" });

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("role,is_suspended").eq("id", notification.user_id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.is_suspended) return json({ ok: true, sent: 0, skipped: "account unavailable" });

    const { data: subscriptions, error: subscriptionError } = await admin
      .from("push_subscriptions")
      .select("id,endpoint,subscription")
      .eq("user_id", notification.user_id);
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length) return json({ ok: true, sent: 0, skipped: "no registered devices" });

    const destination = notificationDestination(profile.role, notification);
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate!);
    const payload = JSON.stringify({
      title: notification.title || "Dental World",
      body: notification.message || "لديك إشعار جديد.",
      type: notification.type || "",
      url: destination,
      tag: notification.id,
      renotify: true,
    });

    let sent = 0;
    let removed = 0;
    let failed = 0;
    await Promise.all(subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, payload, { TTL: 60 * 60 * 12 });
        sent += 1;
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
          const { error: deleteError } = await admin.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
          if (!deleteError) removed += 1;
          const responseBody = (error as { body?: string })?.body || "";
          console.warn("Removed expired or incompatible device endpoint", statusCode, responseBody);
        } else {
          failed += 1;
          const responseBody = (error as { body?: string })?.body || "";
          console.error("Push delivery failed", statusCode, String(error), responseBody);
        }
      }
    }));

    return json({ ok: true, sent, removed, failed, destination });
  } catch (error) {
    console.error("send-web-push failed", notificationId, error);
    return json({ error: "Push delivery failed" }, 500);
  }
});
