-- Ensure dentist registrations receive the dentist profile role.
-- The registration type is validated by this trigger before it is used.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_registration_type text;
  v_terms_version text;
  v_privacy_version text;
begin
  v_registration_type := new.raw_user_meta_data ->> 'legal_registration_type';
  v_terms_version := new.raw_user_meta_data ->> 'legal_terms_version';
  v_privacy_version := new.raw_user_meta_data ->> 'legal_privacy_version';

  if coalesce(new.raw_user_meta_data ->> 'legal_accepted', 'false') <> 'true'
     or coalesce(v_registration_type, '') not in ('patient', 'dentist')
     or v_terms_version is distinct from '2026-12-08-v1'
     or v_privacy_version is distinct from '2026-12-08-v1' then
    raise exception 'legal_consent_required_or_document_version_invalid';
  end if;

  insert into public.profiles (id, full_name, phone, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    case when v_registration_type = 'dentist' then 'dentist' else 'patient' end
  );

  insert into public.legal_acceptances (
    user_id, registration_type, terms_version, privacy_version
  )
  values (
    new.id, v_registration_type, v_terms_version, v_privacy_version
  )
  on conflict (user_id, registration_type, terms_version, privacy_version)
  do nothing;

  return new;
end;
$function$;

-- Repair only dentist-signup accounts previously created with the patient default.
-- The role guard is disabled only around this narrowly scoped migration backfill.
alter table public.profiles disable trigger prevent_profile_role_escalation;
update public.profiles p
set role = 'dentist'
from auth.users u
where p.id = u.id
  and p.role = 'patient'
  and u.raw_user_meta_data ->> 'legal_registration_type' = 'dentist'
  and nullif(u.raw_user_meta_data ->> 'dentist_registration_draft_id', '') is not null;
alter table public.profiles enable trigger prevent_profile_role_escalation;
