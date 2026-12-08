import { supabase } from "./supabase";

export const LEGAL_TERMS_VERSION = "2026-12-08-v1";
export const LEGAL_PRIVACY_VERSION = "2026-12-08-v1";

export type LegalRegistrationType = "patient" | "dentist";

export function legalSignupMetadata(registrationType: LegalRegistrationType) {
  return {
    legal_accepted: true,
    legal_terms_version: LEGAL_TERMS_VERSION,
    legal_privacy_version: LEGAL_PRIVACY_VERSION,
    legal_registration_type: registrationType,
  };
}

export async function persistLegalAcceptance(registrationType: LegalRegistrationType) {
  const { error } = await supabase.rpc("record_legal_acceptance", {
    p_registration_type: registrationType,
    p_terms_version: LEGAL_TERMS_VERSION,
    p_privacy_version: LEGAL_PRIVACY_VERSION,
  });

  if (error) throw error;
}
