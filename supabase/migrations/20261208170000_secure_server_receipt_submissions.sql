-- Server-side verification for all subscription receipts.
-- The Edge Function authenticates the caller, downloads the private object with a server-only key,
-- computes SHA-256 from the stored bytes, then calls these service-role-only routines.

create or replace function public.validate_subscription_payment_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_price numeric(12,2);
  v_user_id uuid;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'server_submission_required';
  end if;

  v_user_id := new.submitted_by;
  if v_user_id is null then
    raise exception 'invalid_submitter';
  end if;

  if new.status <> 'pending' or new.reviewed_by is not null
     or new.reviewed_at is not null or new.admin_note is not null then
    raise exception 'invalid_initial_review_state';
  end if;

  if split_part(new.receipt_path, '/', 1) <> new.clinic_id::text
     or split_part(new.receipt_path, '/', 2) <> v_user_id::text
     or new.receipt_path like '%..%' then
    raise exception 'invalid_receipt_path';
  end if;

  if new.receipt_hash is null or new.receipt_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_receipt_hash';
  end if;

  if not exists (
    select 1 from public.clinics c
    where c.id = new.clinic_id and c.owner_user_id = v_user_id
  ) then
    raise exception 'clinic_owner_only';
  end if;

  select p.price_lyd into v_price
  from public.subscription_plans p
  where p.id = new.plan_id and p.is_active = true;

  if v_price is null then raise exception 'plan_unavailable'; end if;
  if new.amount_lyd <> v_price then raise exception 'amount_mismatch'; end if;
  return new;
end;
$function$;

revoke all on function public.validate_subscription_payment_request() from public, anon, authenticated, service_role;

-- Existing browser-callable RPC accepted a client-provided digest. Disable it;
-- only the verified server workflow below may submit a dentist payment request.
revoke all on function public.submit_dentist_registration(
  uuid,uuid,text,text,text,text,text,text,text,text,text,text,text
) from public, anon, authenticated, service_role;

create or replace function public.submit_dentist_registration_verified(
  p_user_id uuid,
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
  v_plan public.subscription_plans%rowtype;
  v_clinic public.clinics%rowtype;
  v_application public.dentist_applications%rowtype;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'server_submission_required';
  end if;
  if p_user_id is null then raise exception 'invalid_submitter'; end if;
  if length(trim(coalesce(p_full_name,''))) not between 2 and 120 then raise exception 'invalid_full_name'; end if;
  if length(trim(coalesce(p_specialty,''))) not between 2 and 120 then raise exception 'invalid_specialty'; end if;
  if length(trim(coalesce(p_clinic_name,''))) not between 2 and 120 then raise exception 'invalid_clinic_name'; end if;
  if length(trim(coalesce(p_clinic_city,''))) not between 2 and 80 then raise exception 'invalid_city'; end if;
  if length(trim(coalesce(p_payment_method,''))) not between 2 and 80 then raise exception 'invalid_payment_method'; end if;
  if length(trim(coalesce(p_receipt_path,''))) > 500
     or p_receipt_path not like p_clinic_id::text || '/' || p_user_id::text || '/%'
     or p_receipt_path like '%..%' then
    raise exception 'invalid_receipt_path';
  end if;
  if p_receipt_hash is null or p_receipt_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_receipt_hash';
  end if;

  select * into v_clinic from public.clinics
  where id = p_clinic_id and owner_user_id = p_user_id
    and is_registration_draft = true and is_active = false
  for update;
  if not found then raise exception 'registration_clinic_not_found'; end if;

  select * into v_plan from public.subscription_plans
  where id = p_plan_id and is_active = true;
  if not found then raise exception 'subscription_plan_unavailable'; end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'subscription-receipts' and o.name = p_receipt_path
  ) then raise exception 'receipt_upload_not_found'; end if;

  select * into v_application from public.dentist_applications
  where user_id = p_user_id and status = 'pending'
  order by created_at desc limit 1 for update;

  if found then
    if exists (
      select 1 from public.subscription_payment_requests r
      where r.application_id = v_application.id and r.status in ('pending','approved')
    ) then raise exception 'application_payment_already_submitted'; end if;

    update public.dentist_applications set
      full_name = trim(p_full_name), specialty = trim(p_specialty), clinic_id = p_clinic_id,
      clinic_name = trim(p_clinic_name), clinic_city = trim(p_clinic_city),
      bio = nullif(trim(coalesce(p_bio,'')), ''),
      contact_email = lower(trim(p_contact_email)), contact_phone = trim(p_contact_phone)
    where id = v_application.id;
  else
    insert into public.dentist_applications(
      user_id,full_name,specialty,clinic_id,clinic_name,clinic_city,bio,
      contact_email,contact_phone,status
    )
    values(
      p_user_id,trim(p_full_name),trim(p_specialty),p_clinic_id,trim(p_clinic_name),
      trim(p_clinic_city),nullif(trim(coalesce(p_bio,'')), ''),
      lower(trim(p_contact_email)),trim(p_contact_phone),'pending'
    )
    returning * into v_application;
  end if;

  insert into public.subscription_payment_requests(
    clinic_id,plan_id,submitted_by,amount_lyd,payment_method,payment_reference,
    receipt_path,receipt_hash,status,application_id
  )
  values(
    p_clinic_id,p_plan_id,p_user_id,v_plan.price_lyd,trim(p_payment_method),
    nullif(trim(coalesce(p_payment_reference,'')),''),p_receipt_path,p_receipt_hash,
    'pending',v_application.id
  );

  return v_application.id;
end;
$function$;

revoke all on function public.submit_dentist_registration_verified(
  uuid,uuid,uuid,text,text,text,text,text,text,text,text,text,text,text
) from public, anon, authenticated;
grant execute on function public.submit_dentist_registration_verified(
  uuid,uuid,uuid,text,text,text,text,text,text,text,text,text,text,text
) to service_role;

create or replace function public.submit_clinic_subscription_payment_verified(
  p_user_id uuid,
  p_clinic_id uuid,
  p_plan_id uuid,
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
  v_plan public.subscription_plans%rowtype;
  v_request_id uuid;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'server_submission_required';
  end if;
  if p_user_id is null then raise exception 'invalid_submitter'; end if;
  if length(trim(coalesce(p_payment_method,''))) not between 2 and 80 then
    raise exception 'invalid_payment_method';
  end if;
  if length(trim(coalesce(p_receipt_path,''))) > 500
     or p_receipt_path not like p_clinic_id::text || '/' || p_user_id::text || '/%'
     or p_receipt_path like '%..%' then
    raise exception 'invalid_receipt_path';
  end if;
  if p_receipt_hash is null or p_receipt_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_receipt_hash';
  end if;
  if not exists (
    select 1 from public.clinics c
    where c.id = p_clinic_id and c.owner_user_id = p_user_id
      and c.is_registration_draft = false
  ) then raise exception 'clinic_owner_only'; end if;

  select * into v_plan from public.subscription_plans
  where id = p_plan_id and is_active = true;
  if not found then raise exception 'plan_unavailable'; end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'subscription-receipts' and o.name = p_receipt_path
  ) then raise exception 'receipt_upload_not_found'; end if;

  insert into public.subscription_payment_requests(
    clinic_id,plan_id,submitted_by,amount_lyd,payment_method,payment_reference,
    receipt_path,receipt_hash,status
  )
  values(
    p_clinic_id,p_plan_id,p_user_id,v_plan.price_lyd,trim(p_payment_method),
    nullif(trim(coalesce(p_payment_reference,'')),''),p_receipt_path,p_receipt_hash,'pending'
  )
  returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.submit_clinic_subscription_payment_verified(
  uuid,uuid,text,text,text,text,text
) from public, anon, authenticated;
grant execute on function public.submit_clinic_subscription_payment_verified(
  uuid,uuid,text,text,text,text,text
) to service_role;

-- Keep the database-side guard in sync with the earlier live protection.
create or replace function public.prevent_subscription_duration_change_with_pending_payments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.duration_days is distinct from old.duration_days
     and exists (
       select 1 from public.subscription_payment_requests r
       where r.plan_id = old.id and r.status = 'pending'
     ) then
    raise exception 'plan_duration_locked_by_pending_payment';
  end if;
  return new;
end;
$function$;

drop trigger if exists prevent_subscription_duration_change_with_pending_payments
on public.subscription_plans;
create trigger prevent_subscription_duration_change_with_pending_payments
before update of duration_days on public.subscription_plans
for each row execute function public.prevent_subscription_duration_change_with_pending_payments();

revoke all on function public.prevent_subscription_duration_change_with_pending_payments()
from public, anon, authenticated, service_role;

-- The global unique index intentionally includes rejected requests as well:
-- a bank transfer receipt is a one-time proof and must never be recycled.
create unique index if not exists subscription_payment_receipt_hash_uidx
on public.subscription_payment_requests (receipt_hash)
where receipt_hash is not null;

revoke insert on public.subscription_payment_requests from anon, authenticated;
