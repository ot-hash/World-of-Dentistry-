-- Prevent changing a subscription duration while payment requests are pending.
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
