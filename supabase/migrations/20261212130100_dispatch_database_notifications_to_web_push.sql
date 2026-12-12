create or replace function public.dispatch_push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret
    into v_secret
  from vault.decrypted_secrets
  where name = 'dw_push_webhook_secret'
  limit 1;

  if v_secret is null or length(v_secret) < 32 then
    return new;
  end if;

  perform net.http_post(
    url := 'https://tjdizvngjyzlclrvujuz.supabase.co/functions/v1/send-web-push',
    body := jsonb_build_object('notification_id', new.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', v_secret
    ),
    timeout_milliseconds := 5000
  );

  return new;
end;
$$;

revoke all on function public.dispatch_push_notification() from public, anon, authenticated;

drop trigger if exists dispatch_push_notification_trigger on public.notifications;
create trigger dispatch_push_notification_trigger
after insert on public.notifications
for each row execute function public.dispatch_push_notification();
