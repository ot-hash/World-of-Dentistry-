alter table public.clinics
  add column if not exists is_registration_draft boolean not null default false;

alter table public.subscription_payment_requests
  add column if not exists application_id uuid references public.dentist_applications(id) on delete restrict;

create unique index if not exists subscription_payment_requests_application_pending_uidx
  on public.subscription_payment_requests(application_id)
  where application_id is not null and status = 'pending';

create or replace function public.create_dentist_registration_clinic(p_clinic_name text,p_city text,p_phone text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v_user_id uuid := auth.uid();
  v_clinic_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if length(trim(coalesce(p_clinic_name,''))) not between 2 and 120 then raise exception 'invalid_clinic_name'; end if;
  if length(trim(coalesce(p_city,''))) not between 2 and 80 then raise exception 'invalid_city'; end if;
  if exists(select 1 from public.dentists d where d.user_id=v_user_id) then raise exception 'dentist_profile_already_exists'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text,0));
  select c.id into v_clinic_id from public.clinics c
  where c.owner_user_id=v_user_id and c.is_registration_draft=true
  order by c.created_at desc limit 1 for update;

  if v_clinic_id is null then
    insert into public.clinics(name,city,phone,owner_user_id,is_active,is_registration_draft)
    values(trim(p_clinic_name),trim(p_city),nullif(trim(coalesce(p_phone,'')),''),v_user_id,false,true)
    returning id into v_clinic_id;
  else
    update public.clinics set name=trim(p_clinic_name),city=trim(p_city),
      phone=nullif(trim(coalesce(p_phone,'')),'')
    where id=v_clinic_id;
  end if;
  return v_clinic_id;
end;
$$;

revoke all on function public.create_dentist_registration_clinic(text,text,text) from public, anon;
grant execute on function public.create_dentist_registration_clinic(text,text,text) to authenticated;

create or replace function public.submit_dentist_registration(
  p_clinic_id uuid,p_plan_id uuid,p_full_name text,p_specialty text,p_clinic_name text,p_clinic_city text,
  p_bio text,p_contact_email text,p_contact_phone text,p_payment_method text,p_payment_reference text,p_receipt_path text
) returns uuid
language plpgsql security definer set search_path=''
as $$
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
  if length(trim(coalesce(p_receipt_path,'')))>500 or p_receipt_path not like p_clinic_id::text||'/'||v_user_id::text||'/%' then
    raise exception 'invalid_receipt_path';
  end if;

  select * into v_clinic from public.clinics
  where id=p_clinic_id and owner_user_id=v_user_id and is_registration_draft=true and is_active=false for update;
  if not found then raise exception 'registration_clinic_not_found'; end if;

  select * into v_plan from public.subscription_plans where id=p_plan_id and is_active=true;
  if not found then raise exception 'subscription_plan_unavailable'; end if;

  if not exists(select 1 from storage.objects o where o.bucket_id='subscription-receipts' and o.name=p_receipt_path) then
    raise exception 'receipt_upload_not_found';
  end if;

  select * into v_application from public.dentist_applications
  where user_id=v_user_id and status='pending'
  order by created_at desc limit 1 for update;

  if found then
    if exists(select 1 from public.subscription_payment_requests r where r.application_id=v_application.id and r.status in ('pending','approved')) then
      raise exception 'application_payment_already_submitted';
    end if;
    update public.dentist_applications set
      full_name=trim(p_full_name), specialty=trim(p_specialty), clinic_id=p_clinic_id,
      clinic_name=trim(p_clinic_name), clinic_city=trim(p_clinic_city),
      bio=nullif(trim(coalesce(p_bio,'')),''), contact_email=lower(trim(p_contact_email)),
      contact_phone=trim(p_contact_phone)
    where id=v_application.id;
  else
    insert into public.dentist_applications(user_id,full_name,specialty,clinic_id,clinic_name,clinic_city,bio,contact_email,contact_phone,status)
    values(v_user_id,trim(p_full_name),trim(p_specialty),p_clinic_id,trim(p_clinic_name),trim(p_clinic_city),
      nullif(trim(coalesce(p_bio,'')),''),lower(trim(p_contact_email)),trim(p_contact_phone),'pending')
    returning * into v_application;
  end if;

  insert into public.subscription_payment_requests(
    clinic_id,plan_id,submitted_by,amount_lyd,payment_method,payment_reference,receipt_path,status,application_id
  ) values(p_clinic_id,p_plan_id,v_user_id,v_plan.price_lyd,trim(p_payment_method),
    nullif(trim(coalesce(p_payment_reference,'')),''),p_receipt_path,'pending',v_application.id);

  return v_application.id;
end;
$$;

revoke all on function public.submit_dentist_registration(uuid,uuid,text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_dentist_registration(uuid,uuid,text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.review_dentist_application(p_application_id uuid, p_approve boolean)
returns void language plpgsql set search_path=''
as $$
declare
  v_app public.dentist_applications%rowtype;
  v_clinic_id uuid;
  v_requires_payment boolean := false;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;

  select * into v_app from public.dentist_applications where id=p_application_id for update;
  if not found then raise exception 'application_not_found'; end if;
  if v_app.status <> 'pending' then raise exception 'application_already_reviewed'; end if;

  if p_approve then
    if exists(select 1 from public.dentists d where d.user_id=v_app.user_id) then
      raise exception 'user_already_has_dentist_profile';
    end if;

    if v_app.clinic_id is not null then
      select c.id,c.is_registration_draft into v_clinic_id,v_requires_payment
      from public.clinics c where c.id=v_app.clinic_id for update;
      if v_clinic_id is null then raise exception 'clinic_not_found'; end if;
    else
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        lower(trim(v_app.clinic_name)) || '|' || lower(trim(v_app.clinic_city)),0));
      select c.id into v_clinic_id from public.clinics c
      where lower(trim(c.name))=lower(trim(v_app.clinic_name))
        and lower(trim(c.city))=lower(trim(v_app.clinic_city))
      order by c.is_active desc nulls last,c.created_at asc nulls last limit 1;
      if v_clinic_id is null then
        insert into public.clinics(name,city,phone,owner_user_id,is_active)
        values(trim(v_app.clinic_name),trim(v_app.clinic_city),nullif(trim(coalesce(v_app.contact_phone,'')),''),v_app.user_id,true)
        returning id into v_clinic_id;
      end if;
    end if;

    if v_requires_payment and not exists(
      select 1 from public.subscription_payment_requests r
      join public.clinic_subscriptions s on s.clinic_id=r.clinic_id and s.plan_id=r.plan_id
        and s.status='active' and s.ends_at>now()
      where r.application_id=p_application_id and r.status='approved'
    ) then raise exception 'approved_subscription_payment_required'; end if;

    insert into public.dentists(user_id,clinic_id,full_name,specialty,bio,is_approved,is_active)
    values(v_app.user_id,v_clinic_id,v_app.full_name,v_app.specialty,v_app.bio,true,true);
    update public.profiles set role='dentist' where id=v_app.user_id;
    update public.clinics set is_active=true,is_registration_draft=false where id=v_clinic_id and is_registration_draft=true;
    update public.dentist_applications set clinic_id=v_clinic_id,status='approved' where id=p_application_id;
  else
    update public.dentist_applications set status='rejected' where id=p_application_id;
    update public.clinics set is_registration_draft=false where id=v_app.clinic_id and is_registration_draft=true;
  end if;
end;
$$;

revoke all on function public.review_dentist_application(uuid,boolean) from public, anon;
grant execute on function public.review_dentist_application(uuid,boolean) to authenticated;


drop policy if exists "Clinic owners submit payment requests" on public.subscription_payment_requests;
create policy "Clinic owners submit payment requests"
on public.subscription_payment_requests
for insert to authenticated
with check (
  submitted_by=(select auth.uid())
  and status='pending'
  and reviewed_by is null
  and reviewed_at is null
  and admin_note is null
  and application_id is null
  and exists (
    select 1 from public.clinics c
    where c.id=subscription_payment_requests.clinic_id
      and c.owner_user_id=(select auth.uid())
  )
  and exists (
    select 1 from public.subscription_plans p
    where p.id=subscription_payment_requests.plan_id
      and p.is_active=true
      and p.price_lyd=subscription_payment_requests.amount_lyd
  )
  and exists (
    select 1 from storage.objects o
    where o.bucket_id='subscription-receipts'
      and o.name=subscription_payment_requests.receipt_path
      and (storage.foldername(o.name))[1]=subscription_payment_requests.clinic_id::text
      and (storage.foldername(o.name))[2]=(select auth.uid())::text
  )
);
