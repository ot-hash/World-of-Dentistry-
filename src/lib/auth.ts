import { supabase, setRememberMeStorage } from "./supabase";

// Keep production authentication links on the official URL, but let Preview
// deployments send test recovery links back to the same Preview deployment.
export function getAppAuthUrl() {
  const officialOrigin = "https://world-of-dentistry.vercel.app";
  const hostname = window.location.hostname;
  if (hostname === "world-of-dentistry.vercel.app") return officialOrigin;
  if (hostname.endsWith(".vercel.app") || hostname === "localhost" || hostname === "127.0.0.1") {
    return window.location.origin;
  }
  return officialOrigin;
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

async function guardAuthEmail(email: string, action: "signup" | "resend" | "recovery") {
  const { data, error } = await supabase.functions.invoke("guard-auth-email", {
    body: { email: normalizeEmail(email), action },
  });

  if (error) {
    let message = "تعذر الاتصال بخدمة حماية البريد. حاول بعد قليل.";
    const context = (error as { context?: unknown }).context;
    if (context && typeof context === "object" && "json" in context &&
        typeof (context as { json?: unknown }).json === "function") {
      try {
        const payload = await (context as Response).json();
        if (typeof payload?.message === "string") message = payload.message;
      } catch { /* keep the safe fallback */ }
    }
    throw new Error(message);
  }

  if (!data?.allowed) {
    throw new Error(typeof data?.message === "string"
      ? data.message
      : "تم إيقاف طلبات البريد مؤقتاً بسبب تجاوز الحد المسموح.");
  }
}

export async function signUp(
  email: string,
  password: string,
  fullName: string,
  phone: string,
  options?: { redirectTo?: string; metadata?: Record<string, unknown> }
) {
  await guardAuthEmail(email, "signup");

  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: {
      emailRedirectTo: options?.redirectTo || `${getAppAuthUrl()}/appointments`,
      data: {
        full_name: fullName.trim(),
        phone: phone.trim(),
        role: "patient",
        ...(options?.metadata || {}),
      },
    },
  });

  if (error) throw error;
  return data;
}

export async function resendSignupConfirmation(email: string, redirectTo?: string) {
  await guardAuthEmail(email, "resend");

  const { data, error } = await supabase.auth.resend({
    type: "signup",
    email: normalizeEmail(email),
    options: { emailRedirectTo: redirectTo || `${getAppAuthUrl()}/appointments` },
  });
  if (error) throw error;
  return data;
}

export async function signIn(
  email: string,
  password: string,
  rememberMe: boolean = true
) {
  setRememberMeStorage(rememberMe);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });

  if (error) throw error;
  return data;
}

export async function requestPasswordReset(email: string) {
  await guardAuthEmail(email, "recovery");

  const { data, error } = await supabase.auth.resetPasswordForEmail(
    normalizeEmail(email),
    {
      redirectTo: `${getAppAuthUrl()}/reset-password?flow=recovery`,
    }
  );

  if (error) throw error;
  return data;
}

export async function updatePassword(password: string) {
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();

  if (error) throw error;
}

export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;
  return data.user;
}
