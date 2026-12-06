-- Serialize approvals for subscription requests belonging to the same clinic.
-- Prevent concurrent admin approvals from calculating overlapping subscription periods.
create or replace function public.admin_review_subscription_payment(
  p_request_id uuid,
  p_approve boolean,
  p_admin_note text default null
)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_request public.subscription_payment_requests%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_now timestamptz := now();
  v_start timestamptz;
  v_clinic_id uuid;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_request
  from public.subscription_payment_requests
  where id = p_request_id
  for update;

  if not found then raise exception 'request_not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'request_already_reviewed'; end if;

  if p_approve then
    select c.id into v_clinic_id
    from public.clinics c
    where c.id = v_request.clinic_id
    for update;

    if not found then raise exception 'clinic_not_found'; end if;

    select * into v_plan
    from public.subscription_plans
    where id = v_request.plan_id;

    if not found then raise exception 'plan_not_found'; end if;

    select greatest(coalesce(s.ends_at, v_now), v_now)
      into v_start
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
      reviewed_by = auth.uid(),
      reviewed_at = v_now
  where id = p_request_id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'status', case when p_approve then 'approved' else 'rejected' end
  );
end;
$function$;
