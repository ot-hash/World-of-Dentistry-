create or replace function public.push_endpoint_has_recipients(p_endpoint text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.push_subscriptions ps
    where ps.endpoint = p_endpoint
  );
$function$;

revoke all on function public.push_endpoint_has_recipients(text) from public;
grant execute on function public.push_endpoint_has_recipients(text) to authenticated;
