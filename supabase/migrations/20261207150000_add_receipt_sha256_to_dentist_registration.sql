-- Persist the SHA-256 digest calculated from the uploaded receipt bytes.
-- Keep manual payment review unchanged; the digest is for file-integrity auditing.
drop function if exists public.submit_dentist_registration(uuid,uuid,text,text,text,text,text,text,text,text,text,text);

create or replace function public.submit_dentist_registration(
  p_clinic_id uuid,
  p_plan_id uuid,
  p_full_name text,
  p_specialty text,
  p_clinic_name text,
  p_clinic_city text,
  p_bio text,
  p_contact_email text,
  p_contact_phone text,
  p_payment_method text,
  p_payment_reference text,
  p_receipt_path text,
  p_receipt_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_plan public.subscription_plans%rowtype;
  v_clinic public.clinics%rowtype;
  v_application public.dentist_applications%rowtype;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if length(trim(coalesce(p_full_name,''))) not between 2 and 120 then raise exception 'invalid_full_name'; end if;
  if length(trim(coalesce(p_specialty,''))) not between 2 and 120 then raise exception 'invalid_specialty'; end if;
  if length(trim(coalesce(p_clinic_name,''))) not between 2 and 120 then raise exception 'invalid_clinic_name'; end if;
  if length(trim(coalesce(p_clinic_city,''))) not between 2 and 80 then raise exception 'invalid_city'; end if;
  if length(trim(coalesce(p_payment_method,''))) not between 2 and 80 then raise exception 'invalid_payment_method'; end if;
  if length(trim(coalesce(p_receipt_path,''))) > 500
     or p_receipt_path not like p_clinic_id::text || '/' || v_user_id::text || '/%' then
    raise exception 'invalid_receipt_path';
  end if;
  if p_receipt_hash is null or p_receipt_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_receipt_hash';
  end if;

  select * into v_clinic from public.clinics
  where id=p_clinic_id and owner_user_id=v_user_id and is_registration_draft=true and is_active=false
  for update;
  if not found then raise exception 'registration_clinic_not_found'; end if;

  select * into v_plan from public.subscription_plans where id=p_plan_id and is_active=true;
  if not found then raise exception 'subscription_plan_unavailable'; end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id='subscription-receipts' and o.name=p_receipt_path
  ) then
    raise exception 'receipt_upload_not_found';
  end if;

  select * into v_application from public.dentist_applications
  where user_id=v_user_id and status='pending'
  order by created_at desc limit 1 for update;

  if found then
    if exists (
      select 1 from public.subscription_payment_requests r
      where r.application_id=v_application.id and r.status in ('pending','approved')
    ) then
      raise exception 'application_payment_already_submitted';
    end if;
    update public.dentist_applications set
      full_name=trim(p_full_name), specialty=trim(p_specialty), clinic_id=p_clinic_id,
      clinic_name=trim(p_clinic_name), clinic_city=trim(p_clinic_city),
      bio=nullif(trim(coalesce(p_bio,'')),''), contact_email=lower(trim(p_contact_email)),
      contact_phone=trim(p_contact_phone)
    where id=v_application.id;
  else
    insert into public.dentist_applications(
      user_id,full_name,specialty,clinic_id,clinic_name,clinic_city,bio,contact_email,contact_phone,status
    )
    values(
      v_user_id,trim(p_full_name),trim(p_specialty),p_clinic_id,trim(p_clinic_name),trim(p_clinic_city),
      nullif(trim(coalesce(p_bio,'')),''),lower(trim(p_contact_email)),trim(p_contact_phone),'pending'
    )
    returning * into v_application;
  end if;

  insert into public.subscription_payment_requests(
    clinic_id,plan_id,submitted_by,amount_lyd,payment_method,payment_reference,
    receipt_path,receipt_hash,status,application_id
  )
  values(
    p_clinic_id,p_plan_id,v_user_id,v_plan.price_lyd,trim(p_payment_method),
    nullif(trim(coalesce(p_payment_reference,'')),''),p_receipt_path,p_receipt_hash,'pending',v_application.id
  );

  return v_application.id;
end;
$function$;

revoke all on function public.submit_dentist_registration(uuid,uuid,text,text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_dentist_registration(uuid,uuid,text,text,text,text,text,text,text,text,text,text,text) to authenticated;
