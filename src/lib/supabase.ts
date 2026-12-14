impor
// Capture password-recovery sessions immediately, before route components mount.
// Recovery sessions are temporary and must never be treated as ordinary sign-ins.
const PASSWORD_RECOVERY_KEY = "dental-world-password-recovery";
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    try { sessionStorage.setItem(PASSWORD_RECOVERY_KEY, "true"); } catch { /* storage may be unavailable */ }
  }
});
t { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://tjdizvngjyzlclrvujuz.supabase.co";

const supabaseAnonKey =
  "sb_publishable_7A9w0S-0gyZLTQC1kWpT3Q_nSoO23SU";

const REMEMBER_KEY = "dental-world-remember-me";

function getStorage() {
  const rememberMe =
    localStorage.getItem(REMEMBER_KEY) !== "false";

  return rememberMe ? localStorage : sessionStorage;
}

export function setRememberMeStorage(rememberMe: boolean) {
  localStorage.setItem(
    REMEMBER_KEY,
    rememberMe ? "true" : "false"
  );
}

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: {
        getItem: (key) => getStorage().getItem(key),
        setItem: (key, value) => getStorage().setItem(key, value),
        removeItem: (key) => getStorage().removeItem(key),
      },
    },
  }
);
