-- Dental World: clinic ownership on first approval + cancelled appointment chat access.
-- The database changes are applied directly; this migration records the same state for source control.

create or replace function public.review_dentist_application(p_application_id uuid, p_approve boolean)
returns void
language plpgsql
set search_path = ''
as $function$
declare
  v_app public.dentist_applications%rowtype;
  v_clinic_id uuid;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_app
  from public.dentist_applications
  where id = p_application_id
  for update;

  if not found then raise exception 'application_not_found'; end if;
  if v_app.status <> 'pending' then raise exception 'application_already_reviewed'; end if;

  if p_approve then
    if exists(select 1 from public.dentists d where d.user_id = v_app.user_id) then
      raise exception 'user_already_has_dentist_profile';
    end if;

    if v_app.clinic_id is not null then
      select c.id into v_clinic_id
      from public.clinics c
      where c.id = v_app.clinic_id;
      if v_clinic_id is null then raise exception 'clinic_not_found'; end if;
    else
      -- Serialize approvals for the same normalized clinic name/city to avoid duplicate clinics.
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          lower(trim(v_app.clinic_name)) || '|' || lower(trim(v_app.clinic_city)),
          0
        )
      );

      select c.id into v_clinic_id
      from public.clinics c
      where lower(trim(c.name)) = lower(trim(v_app.clinic_name))
        and lower(trim(c.city)) = lower(trim(v_app.clinic_city))
      order by c.is_active desc nulls last, c.created_at asc nulls last
      limit 1;

      if v_clinic_id is null then
        insert into public.clinics(name, city, phone, owner_user_id, is_active)
        values(
          trim(v_app.clinic_name),
          trim(v_app.clinic_city),
          nullif(trim(coalesce(v_app.contact_phone, '')), ''),
          v_app.user_id,
          true
        )
        returning id into v_clinic_id;
      end if;
    end if;

    insert into public.dentists(user_id, clinic_id, full_name, specialty, bio, is_approved, is_active)
    values(v_app.user_id, v_clinic_id, v_app.full_name, v_app.specialty, v_app.bio, true, true);

    update public.profiles set role = 'dentist' where id = v_app.user_id;
    update public.dentist_applications
    set clinic_id = v_clinic_id, status = 'approved'
    where id = p_application_id;
  else
    update public.dentist_applications
    set status = 'rejected'
    where id = p_application_id;
  end if;
end;
$function$;

-- Cancelled appointments remain open for the participants to coordinate a new time.
drop policy if exists "Appointment participants read messages" on public.appointment_messages;
create policy "Appointment participants read messages"
on public.appointment_messages
for select to authenticated
using (
  public.is_appointment_participant(appointment_id)
  and exists (
    select 1 from public.appointments a
    where a.id = appointment_messages.appointment_id
      and a.status <> 'rejected'
  )
);

drop policy if exists "Appointment participants send messages" on public.appointment_messages;
create policy "Appointment participants send messages"
on public.appointment_messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and public.is_appointment_participant(appointment_id)
  and exists (
    select 1 from public.appointments a
    where a.id = appointment_messages.appointment_id
      and a.status <> 'rejected'
  )
);

drop policy if exists "Appointment participants upload chat images" on storage.objects;
create policy "Appointment participants upload chat images"
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'dental-chat-images'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and public.is_appointment_participant(((storage.foldername(name))[1])::uuid)
  and exists (
    select 1 from public.appointments a
    where a.id::text = (storage.foldername(objects.name))[1]
      and a.status <> 'rejected'
  )
);

drop policy if exists "Appointment participants view chat images" on storage.objects;
create policy "Appointment participants view chat images"
on storage.objects
for select to authenticated
using (
  bucket_id = 'dental-chat-images'
  and public.is_appointment_participant(((storage.foldername(name))[1])::uuid)
  and exists (
    select 1 from public.appointments a
    where a.id::text = (storage.foldername(objects.name))[1]
      and a.status <> 'rejected'
  )
);
