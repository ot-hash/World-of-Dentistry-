
import { supabase, setRememberMeStorage } from "./supabase";

export async function signUp(
  email: string,
  password: string,
  fullName: string
) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        role: "patient",
      },
    },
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
    email,
    password,
  });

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
