-- Remove broad table-level SELECT so clinic contact fields cannot be
-- queried directly by public or signed-in patients.
revoke select on table public.clinics from anon, authenticated;

-- Public directory fields only.
grant select (id, name, city, description, image_url, is_active, created_at)
on table public.clinics to anon;

-- Authenticated application flows also need ownership/status identifiers.
-- Exact address and clinic phone remain available only through guarded RPCs.
grant select (id, name, city, description, image_url, is_active, created_at, owner_user_id, is_registration_draft)
on table public.clinics to authenticated;
