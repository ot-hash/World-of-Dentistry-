import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigin = (origin: string) => {
  try {
    const host = new URL(origin).hostname;
    return host === "world-of-dentistry-e7e7.vercel.app" ||
      host === "world-of-dentistry.vercel.app" ||
      (host.startsWith("world-of-dentistry-") && host.endsWith("-otman-s-projects-5af281e5.vercel.app")) ||
      host === "localhost" || host === "127.0.0.1";
  } catch { return false; }
};

const json = (body: unknown, status: number, origin: string | null) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin",
    ...(origin && allowedOrigin(origin) ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    } : {})
  }
});

async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigin(origin)) return new Response("Forbidden", { status: 403 });
    return new Response("ok", { headers: {
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin"
    }});
  }
  if (req.method !== "POST") return json({ allowed: false, message: "Method not allowed" }, 405, origin);
  if (!origin || !allowedOrigin(origin)) return json({ allowed: false, message: "Origin not allowed" }, 403, origin);
  try {
    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const action = typeof body?.action === "string" ? body.action : "";
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254 ||
        !["signup", "resend", "recovery"].includes(action)) {
      return json({ allowed: false, message: "بيانات الطلب غير صحيحة." }, 400, origin);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ allowed: false, message: "خدمة الحماية غير مهيأة حالياً." }, 503, origin);
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const actionBucket = action === "recovery" ? "recovery" : "signup";
    const { data, error } = await client.rpc("consume_auth_email_attempt", {
      p_email_hash: await fingerprint(email),
      p_action: actionBucket
    });
    if (error) {
      console.error("auth email guard RPC failed", error.message);
      return json({ allowed: false, message: "تعذر التحقق من حد الإرسال. حاول لاحقاً." }, 503, origin);
    }
    if (!data?.allowed) return json({
      allowed: false,
      message: data?.message || "تم إيقاف طلبات البريد مؤقتاً بسبب تجاوز الحد المسموح.",
      retry_after_seconds: Number(data?.retry_after_seconds || 3600)
    }, 429, origin);
    return json({ allowed: true, remaining: data.remaining }, 200, origin);
  } catch (error) {
    console.error("auth email guard error", error);
    return json({ allowed: false, message: "تعذر معالجة طلب الحماية." }, 400, origin);
  }
});
