import { supabase, setRememberMeStorage } from "./supabase";

export const APP_AUTH_URL =
  "https://world-of-dentistry-git-chatgpt-fc992e-otman-s-projects-5af281e5.vercel.app";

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
  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: {
      // Patient sign-ups return to the patient area by default.
      // DentistRegistration explicitly overrides this with /register-dentist.
      emailRedirectTo: options?.redirectTo || `${APP_AUTH_URL}/appointments`,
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
    options: { emailRedirectTo: redirectTo || `${APP_AUTH_URL}/appointments` },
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
      redirectTo: `${APP_AUTH_URL}/reset-password`,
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
