import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_DENTIST_BYTES = 5 * 1024 * 1024;
const MAX_CLINIC_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function resolveKeyMap(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    const envName = parsed.default;
    if (!envName) return null;
    return Deno.env.get(envName) ?? (envName.startsWith("sb_") ? envName : null);
  } catch {
    return null;
  }
}

function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

function safeError(message: string) {
  if (message.includes("subscription_payment_receipt_hash_uidx")) return { status: 409, code: "receipt_already_used", message: "هذا الإيصال سبق استخدامه ولا يمكن إرساله مرة أخرى." };
  if (message.includes("subscription_payment_reference_uidx")) return { status: 409, code: "payment_reference_already_used", message: "رقم مرجع الدفع مستخدم في طلب سابق." };
  if (message.includes("subscription_one_pending_per_clinic_idx")) return { status: 409, code: "pending_request_exists", message: "لديك طلب اشتراك قيد المراجعة بالفعل." };
  if (message.includes("application_payment_already_submitted") || message.includes("subscription_payment_requests_application_pending_uidx")) return { status: 409, code: "application_payment_exists", message: "يوجد طلب دفع قيد المراجعة أو معتمد لطلب الطبيب." };
  if (message.includes("registration_clinic_not_found") || message.includes("clinic_owner_only")) return { status: 403, code: "clinic_not_owned", message: "لا تملك صلاحية إرسال إيصال لهذه العيادة." };
  if (message.includes("receipt_upload_not_found")) return { status: 400, code: "receipt_not_found", message: "لم نعثر على ملف الإيصال المرفوع." };
  if (message.includes("plan_unavailable") || message.includes("subscription_plan_unavailable")) return { status: 400, code: "plan_unavailable", message: "الباقة المختارة لم تعد متاحة." };
  return { status: 400, code: "submission_failed", message: "تعذر تسجيل طلب الدفع. تحقق من البيانات وحاول مرة أخرى." };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "authentication_required" });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = resolveKeyMap(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")) ?? Deno.env.get("SUPABASE_ANON_KEY");
    const secretKey = resolveKeyMap(Deno.env.get("SUPABASE_SECRET_KEYS")) ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !publishableKey || !secretKey) {
      return json(500, { error: "server_configuration_missing" });
    }

    const token = authorization.slice("Bearer ".length);
    const userClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json(401, { error: "invalid_session" });
    const userId = authData.user.id;

    const admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json();
    const kind = body?.kind;
    const receiptPath = body?.receipt_path;
    const clinicId = kind === "dentist" ? body?.dentist?.clinic_id : body?.clinic_id;
    if (!["dentist", "clinic"].includes(kind) || typeof receiptPath !== "string" ||
        typeof clinicId !== "string" || !UUID_RE.test(clinicId)) {
      return json(400, { error: "invalid_request" });
    }

    const parts = receiptPath.split("/");
    if (parts.length !== 3 || parts[0] !== clinicId || parts[1] !== userId ||
        parts.some((part: string) => !part || part === "." || part === "..") ||
        !/^[A-Za-z0-9-]+\.(pdf|jpg|jpeg|png|webp)$/i.test(parts[2])) {
      return json(400, { error: "invalid_receipt_path" });
    }

    const { data: receiptBlob, error: downloadError } = await admin.storage
      .from("subscription-receipts").download(receiptPath);
    if (downloadError || !receiptBlob) return json(400, { error: "receipt_not_found" });

    const maxBytes = kind === "dentist" ? MAX_DENTIST_BYTES : MAX_CLINIC_BYTES;
    if (receiptBlob.size <= 0 || receiptBlob.size > maxBytes) return json(413, { error: "receipt_size_invalid" });

    const bytes = new Uint8Array(await receiptBlob.arrayBuffer());
    const actualMime = sniffMime(bytes);
    if (!actualMime || !ALLOWED_MIME.has(actualMime) ||
        (receiptBlob.type && receiptBlob.type !== actualMime)) {
      return json(415, { error: "receipt_file_type_invalid" });
    }
    const extension = parts[2].split(".").pop()?.toLowerCase();
    const extensionMatches: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
    if (!extension || extensionMatches[extension] !== actualMime) return json(415, { error: "receipt_extension_mismatch" });

    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const receiptHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");

    let result;
    if (kind === "dentist") {
      const d = body.dentist ?? {};
      if (d.clinic_id !== clinicId) return json(400, { error: "invalid_request" });
      const { data, error } = await admin.rpc("submit_dentist_registration_verified", {
        p_user_id: userId,
        p_clinic_id: clinicId,
        p_plan_id: d.plan_id,
        p_full_name: d.full_name,
        p_specialty: d.specialty,
        p_clinic_name: d.clinic_name,
        p_clinic_city: d.clinic_city,
        p_bio: d.bio ?? null,
        p_contact_email: d.contact_email,
        p_contact_phone: d.contact_phone,
        p_payment_method: d.payment_method,
        p_payment_reference: d.payment_reference ?? null,
        p_receipt_path: receiptPath,
        p_receipt_hash: receiptHash,
      });
      if (error) {
        const mapped = safeError(error.message);
        return json(mapped.status, { error: mapped.code, message: mapped.message });
      }
      result = { application_id: data };
    } else {
      const { data, error } = await admin.rpc("submit_clinic_subscription_payment_verified", {
        p_user_id: userId,
        p_clinic_id: clinicId,
        p_plan_id: body.plan_id,
        p_payment_method: body.payment_method,
        p_payment_reference: body.payment_reference ?? null,
        p_receipt_path: receiptPath,
        p_receipt_hash: receiptHash,
      });
      if (error) {
        const mapped = safeError(error.message);
        return json(mapped.status, { error: mapped.code, message: mapped.message });
      }
      result = { request_id: data };
    }

    return json(200, { success: true, ...result });
  } catch {
    return json(400, { error: "invalid_request", message: "تعذر معالجة الطلب. تحقق من البيانات وحاول مرة أخرى." });
  }
});
