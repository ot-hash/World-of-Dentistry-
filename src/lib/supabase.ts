
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://tjdizvngjyzlclrvujuz.supabase.co";

const supabaseAnonKey =
  "sb_publishable_7A9w0S-0gyZLTQC1kWpT3Q_nSoO23SU";

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
    },
  }
);
