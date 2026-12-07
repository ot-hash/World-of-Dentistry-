-- Harden admin review of dentist applications and payment requests.
-- Both RPCs perform a multi-table transaction and enforce the admin role internally.

CREATE OR REPLACE FUNCTION public.review_dentist_application(p_application_id uuid, p_approve boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_app public.dentist_applications%rowtype;
  v_clinic_id uuid;
  v_existing_dentist public.dentists%rowtype;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;

  select * into v_app from public.dentist_applications
  where id = p_application_id for update;
  if not found then raise exception 'application_not_found'; end if;

  if v_app.status = 'approved' then
    select * into v_existing_dentist from public.dentists where user_id = v_app.user_id;
    if found and v_existing_dentist.is_approved = true and v_existing_dentist.is_active = true then return; end if;
    if found then raise exception 'approved_application_profile_requires_admin_repair'; end if;
  elsif v_app.status <> 'pending' then
    raise exception 'application_already_reviewed';
  end if;

  if p_approve then
    select * into v_existing_dentist from public.dentists where user_id = v_app.user_id for update;
    if found then raise exception 'user_already_has_dentist_profile'; end if;

    if v_app.clinic_id is not null then
      select c.id into v_clinic_id from public.clinics c where c.id = v_app.clinic_id for update;
      if v_clinic_id is null then raise exception 'clinic_not_found'; end if;
    else
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(lower(trim(v_app.clinic_name)) || '|' || lower(trim(v_app.clinic_city)), 0)
      );
      select c.id into v_clinic_id from public.clinics c
      where lower(trim(c.name)) = lower(trim(v_app.clinic_name))
        and lower(trim(c.city)) = lower(trim(v_app.clinic_city))
      order by c.is_active desc nulls last, c.created_at asc nulls last limit 1;
      if v_clinic_id is null then
        insert into public.clinics(name, city, phone, owner_user_id, is_active)
        values (trim(v_app.clinic_name), trim(v_app.clinic_city),
          nullif(trim(coalesce(v_app.contact_phone, '')), ''), v_app.user_id, true)
        returning id into v_clinic_id;
      end if;
    end if;

    if not exists (
      select 1 from public.subscription_payment_requests r
      join public.clinic_subscriptions s
        on s.clinic_id = r.clinic_id and s.plan_id = r.plan_id
       and s.status = 'active' and s.ends_at > now()
      where r.application_id = p_application_id
        and r.clinic_id = v_clinic_id and r.status = 'approved'
    ) then raise exception 'approved_subscription_payment_required'; end if;

    insert into public.dentists(user_id, clinic_id, full_name, specialty, bio, is_approved, is_active)
    values (v_app.user_id, v_clinic_id, v_app.full_name, v_app.specialty, v_app.bio, true, true);

    update public.profiles set role = 'dentist' where id = v_app.user_id;
    update public.clinics set is_active = true, is_registration_draft = false where id = v_clinic_id;
    update public.dentist_applications set clinic_id = v_clinic_id, status = 'approved' where id = p_application_id;
  else
    update public.dentist_applications set status = 'rejected' where id = p_application_id;
    update public.subscription_payment_requests
    set status = 'rejected',
        admin_note = coalesce(nullif(admin_note, ''), 'تم رفض طلب الطبيب المرتبط بهذا الإيصال'),
        reviewed_by = auth.uid(), reviewed_at = now()
    where application_id = p_application_id and status = 'pending';
    update public.clinics set is_registration_draft = false
    where id = v_app.clinic_id and is_registration_draft = true;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.review_dentist_application(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_dentist_application(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_review_subscription_payment(
  p_request_id uuid, p_approve boolean, p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_request public.subscription_payment_requests%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_now timestamptz := now();
  v_start timestamptz;
  v_clinic_id uuid;
  v_application_status text;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;

  select * into v_request from public.subscription_payment_requests
  where id = p_request_id for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'request_already_reviewed'; end if;

  if p_approve and v_request.application_id is not null then
    select a.status into v_application_status
    from public.dentist_applications a
    where a.id = v_request.application_id for update;
    if v_application_status is distinct from 'pending' then
      raise exception 'dentist_application_not_pending';
    end if;
  end if;

  if p_approve then
    select c.id into v_clinic_id from public.clinics c
    where c.id = v_request.clinic_id for update;
    if not found then raise exception 'clinic_not_found'; end if;

    select * into v_plan from public.subscription_plans where id = v_request.plan_id;
    if not found then raise exception 'plan_not_found'; end if;

    select greatest(coalesce(s.ends_at, v_now), v_now) into v_start
    from public.clinic_subscriptions s
    where s.clinic_id = v_request.clinic_id and s.status = 'active';
    if v_start is null then v_start := v_now; end if;

    insert into public.clinic_subscriptions
      (clinic_id, plan_id, status, starts_at, ends_at, activated_by, updated_at)
    values
      (v_request.clinic_id, v_request.plan_id, 'active', v_start,
       v_start + pg_catalog.make_interval(days => v_plan.duration_days), auth.uid(), v_now)
    on conflict (clinic_id) do update set
      plan_id = excluded.plan_id,
      status = 'active',
      starts_at = case
        when public.clinic_subscriptions.status = 'active'
         and public.clinic_subscriptions.ends_at > v_now
        then public.clinic_subscriptions.starts_at
        else excluded.starts_at
      end,
      ends_at = excluded.ends_at,
      activated_by = excluded.activated_by,
      updated_at = v_now;
  end if;

  update public.subscription_payment_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      admin_note = nullif(pg_catalog.left(pg_catalog.coalesce(p_admin_note, ''), 1000), ''),
      reviewed_by = auth.uid(), reviewed_at = v_now
  where id = p_request_id;

  return pg_catalog.jsonb_build_object(
    'success', true, 'status', case when p_approve then 'approved' else 'rejected' end
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_subscription_payment(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_subscription_payment(uuid, boolean, text) TO authenticated, service_role;
