-- Dental World security hardening (2026-12-06)
-- Idempotent migration mirroring the database hardening applied to the project.

-- Prevent users from changing their own account role through overlapping profile UPDATE policies.
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.role is distinct from old.role
     and not public.is_admin() then
    raise exception 'Only administrators can change account roles';
  end if;
  return new;
end;
$function$;

drop trigger if exists prevent_profile_role_escalation on public.profiles;
create trigger prevent_profile_role_escalation
before update of role on public.profiles
for each row execute function public.prevent_profile_role_escalation();

revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;

-- A dentist may edit public profile details, but cannot move the account to another clinic.
create or replace function public.protect_dentist_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.is_approved is distinct from old.is_approved
     or new.clinic_id is distinct from old.clinic_id then
    raise exception 'You cannot modify protected dentist fields';
  end if;

  return new;
end;
$function$;

-- A review is accepted only from the signed-in patient after a completed appointment.
create or replace function public.validate_review_completed_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null
     or new.patient_id is distinct from (select auth.uid()) then
    raise exception 'You can only submit your own review';
  end if;

  if not exists (
    select 1
    from public.appointments a
    where a.patient_id = new.patient_id
      and a.dentist_id = new.dentist_id
      and a.status = 'completed'
  ) then
    raise exception 'A completed appointment is required before reviewing this dentist';
  end if;

  return new;
end;
$function$;

drop trigger if exists validate_review_completed_appointment on public.reviews;
create trigger validate_review_completed_appointment
before insert on public.reviews
for each row execute function public.validate_review_completed_appointment();

revoke all on function public.validate_review_completed_appointment() from public, anon, authenticated;

-- Keep the dentist-owner helper on an empty search_path.
create or replace function public.is_approved_dentist_owner(target_dentist_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.dentists
    where id = target_dentist_id
      and user_id = (select auth.uid())
      and is_approved = true
  );
$function$;

-- Appointments are archived, not permanently deleted by patients or dentists.
drop policy if exists "Dentists delete completed own appointments" on public.appointments;
drop policy if exists "Patients delete completed own appointments" on public.appointments;

-- Only terminal appointments older than 30 days can be archived by their participants.
drop policy if exists "Users archive own appointments" on public.appointment_archives;
create policy "Users archive own appointments"
on public.appointment_archives
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.appointments a
    where a.id = appointment_archives.appointment_id
      and a.status in ('cancelled','rejected','completed')
      and a.appointment_date < (timezone('Africa/Tripoli', now())::date - 30)
      and (
        a.patient_id = (select auth.uid())
        or exists (
          select 1 from public.dentists d
          where d.id = a.dentist_id
            and d.user_id = (select auth.uid())
        )
      )
  )
);

-- Correct storage object references in subscription receipt policies.
drop policy if exists "Clinic owners upload their payment receipts" on storage.objects;
create policy "Clinic owners upload their payment receipts"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'subscription-receipts'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.clinics c
    where c.id::text = (storage.foldername(objects.name))[1]
      and c.owner_user_id = (select auth.uid())
  )
);

drop policy if exists "Clinic owners and admins view payment receipts" on storage.objects;
create policy "Clinic owners and admins view payment receipts"
on storage.objects for select to authenticated
using (
  bucket_id = 'subscription-receipts'
  and (
    (select public.is_admin())
    or (
      (storage.foldername(name))[2] = (select auth.uid())::text
      and exists (
        select 1 from public.clinics c
        where c.id::text = (storage.foldername(objects.name))[1]
          and c.owner_user_id = (select auth.uid())
      )
    )
  )
);

-- Permit cleanup of failed uploads only while no payment request references the file.
drop policy if exists "Clinic owners delete unlinked receipt uploads" on storage.objects;
create policy "Clinic owners delete unlinked receipt uploads"
on storage.objects for delete to authenticated
using (
  bucket_id = 'subscription-receipts'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.clinics c
    where c.id::text = (storage.foldername(objects.name))[1]
      and c.owner_user_id = (select auth.uid())
  )
  and not exists (
    select 1 from public.subscription_payment_requests r
    where r.receipt_path = objects.name
  )
);

-- Least-privilege table grants: anonymous visitors are read-only, and API roles
-- cannot TRUNCATE tables or create triggers/references through table grants.
revoke insert, update, delete, truncate, references, trigger
on all tables in schema public from anon;

revoke truncate, references, trigger
on all tables in schema public from authenticated;

-- Apply the same baseline to objects created by the postgres migration role later.
alter default privileges for role postgres in schema public
revoke insert, update, delete, truncate, references, trigger on tables from anon;

alter default privileges for role postgres in schema public
revoke truncate, references, trigger on tables from authenticated;

alter default privileges for role postgres in schema public
revoke execute on functions from public, anon, authenticated;
