-- Keep dentist application decisions and unreviewed payment records consistent.
-- A repeated approval call is idempotent when the dentist is already active and approved.
CREATE OR REPLACE FUNCTION public.review_dentist_application(p_application_id uuid, p_approve boolean)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
declare
  v_app public.dentist_applications%rowtype;
  v_clinic_id uuid;
  v_existing_dentist public.dentists%rowtype;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into v_app from public.dentist_applications where id=p_application_id for update;
  if not found then raise exception 'application_not_found'; end if;

  if v_app.status='approved' then
    select * into v_existing_dentist from public.dentists where user_id=v_app.user_id;
    if found and v_existing_dentist.is_approved=true and v_existing_dentist.is_active=true then return; end if;
    if found then raise exception 'approved_application_profile_requires_admin_repair'; end if;
  elsif v_app.status <> 'pending' then
    raise exception 'application_already_reviewed';
  end if;

  if p_approve then
    select * into v_existing_dentist from public.dentists where user_id=v_app.user_id;
    if found then raise exception 'user_already_has_dentist_profile'; end if;

    if v_app.clinic_id is not null then
      select c.id into v_clinic_id from public.clinics c where c.id=v_app.clinic_id for update;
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
        values(trim(v_app.clinic_name),trim(v_app.clinic_city),
          nullif(trim(coalesce(v_app.contact_phone,'')),''),v_app.user_id,true)
        returning id into v_clinic_id;
      end if;
    end if;

    if not exists (
      select 1 from public.subscription_payment_requests r
      join public.clinic_subscriptions s on s.clinic_id=r.clinic_id and s.plan_id=r.plan_id
        and s.status='active' and s.ends_at>now()
      where r.application_id=p_application_id and r.clinic_id=v_clinic_id and r.status='approved'
    ) then raise exception 'approved_subscription_payment_required'; end if;

    insert into public.dentists(user_id,clinic_id,full_name,specialty,bio,is_approved,is_active)
    values(v_app.user_id,v_clinic_id,v_app.full_name,v_app.specialty,v_app.bio,true,true);
    update public.profiles set role='dentist' where id=v_app.user_id;
    update public.clinics set is_active=true,is_registration_draft=false
      where id=v_clinic_id and is_registration_draft=true;
    update public.dentist_applications set clinic_id=v_clinic_id,status='approved'
      where id=p_application_id;
  else
    update public.dentist_applications set status='rejected' where id=p_application_id;
    update public.subscription_payment_requests
      set status='rejected',
          admin_note=coalesce(nullif(admin_note,''),'تم رفض طلب الطبيب المرتبط بهذا الإيصال'),
          reviewed_by=auth.uid(),
          reviewed_at=now()
      where application_id=p_application_id and status='pending';
    update public.clinics set is_registration_draft=false
      where id=v_app.clinic_id and is_registration_draft=true;
  end if;
end;
$function$;
