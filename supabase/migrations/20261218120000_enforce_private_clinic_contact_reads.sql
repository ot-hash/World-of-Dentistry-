-- Release the guarded clinic-contact access model after the matching frontend is deployed.
-- Public directory pages read only non-sensitive clinic fields.
-- Admins use get_admin_clinics(); eligible owners/patients use get_clinic_private_contact().
revoke select on table public.clinics from anon, authenticated;

grant select (id, name, city, description, image_url, is_active, created_at)
on table public.clinics to anon;

grant select (id, name, city, description, image_url, is_active, created_at, owner_user_id, is_registration_draft)
on table public.clinics to authenticated;

-- Keep the guarded RPCs available only to signed-in users.
revoke all on function public.get_admin_clinics() from public, anon;
revoke all on function public.get_clinic_private_contact(uuid) from public, anon;
grant execute on function public.get_admin_clinics() to authenticated;
grant execute on function public.get_clinic_private_contact(uuid) to authenticated;

-- This helper only reports whether an arbitrary push endpoint exists and is not
-- used by application RPCs or policies. Do not expose it as a probing endpoint.
revoke all on function public.push_endpoint_has_recipients(text) from public, anon, authenticated;
