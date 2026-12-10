import { supabase, setRememberMeStorage } from "./supabase";

export function getAppAuthUrl() {
  if (typeof window === "undefined") {
    throw new Error("لا يمكن تحديد عنوان التطبيق خارج المتصفح.");
  }
  return window.location.origin;
}

export function getPasswordStrengthError(password: string): string | null {
  if (password.length < 12) return "كلمة المرور يجب أن تتكون من 12 حرفاً على الأقل.";
  if (!/[a-z]/.test(password)) return "أضف حرفاً إنجليزياً صغيراً واحداً على الأقل.";
  if (!/[A-Z]/.test(password)) return "أضف حرفاً إنجليزياً كبيراً واحداً على الأقل.";
  if (!/[0-9]/.test(password)) return "أضف رقماً واحداً على الأقل.";
  if (!/[^A-Za-z0-9]/.test(password)) return "أضف رمزاً خاصاً واحداً على الأقل مثل @ أو #.";
  return null;
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function signUp(
  email: string,
  password: string,
  fullName: string,
  phone: string,
  options?: { redirectTo?: string; metadata?: Record<string, unknown> }
) {
  const passwordError = getPasswordStrengthError(password);
  if (passwordError) throw new Error(passwordError);

  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: {
      // Patient sign-ups return to the patient area by default.
      // DentistRegistration explicitly overrides this with /register-dentist.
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
  const { data, error } = await supabase.auth.resetPasswordForEmail(
    normalizeEmail(email),
    {
      redirectTo: `${getAppAuthUrl()}/reset-password`,
    }
  );

  if (error) throw error;
  return data;
}

export async function updatePassword(password: string) {
  const passwordError = getPasswordStrengthError(password);
  if (passwordError) throw new Error(passwordError);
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
