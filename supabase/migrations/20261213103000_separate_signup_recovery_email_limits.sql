alter table public.auth_email_guard
  add column if not exists action_type text not null default 'signup';

alter table public.auth_email_guard
  drop constraint if exists auth_email_guard_pkey;

alter table public.auth_email_guard
  add constraint auth_email_guard_pkey primary key (email_hash, action_type);

alter table public.auth_email_guard
  drop constraint if exists auth_email_guard_action_type_check;

alter table public.auth_email_guard
  add constraint auth_email_guard_action_type_check
  check (action_type in ('signup', 'recovery'));

create or replace function public.consume_auth_email_attempt(
  p_email_hash text,
  p_action text default 'signup'
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_row public.auth_email_guard%rowtype;
  v_now timestamptz := now();
  v_minutes integer;
  v_action text := lower(coalesce(p_action, 'signup'));
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid email fingerprint';
  end if;
  if v_action not in ('signup', 'recovery') then
    raise exception 'Invalid email action';
  end if;

  insert into public.auth_email_guard(email_hash, action_type)
  values (p_email_hash, v_action)
  on conflict (email_hash, action_type) do nothing;

  select * into v_row
  from public.auth_email_guard
  where email_hash = p_email_hash and action_type = v_action
  for update;

  if v_row.blocked_until is not null and v_row.blocked_until > v_now then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'temporarily_blocked',
      'retry_after_seconds', greatest(1, ceil(extract(epoch from (v_row.blocked_until - v_now)))::integer),
      'message', 'تم إيقاف إرسال رسائل هذا النوع لهذا البريد مؤقتاً. يرجى الانتظار حتى انتهاء مدة الحماية.'
    );
  end if;

  if v_row.last_violation_at is not null and v_row.last_violation_at < v_now - interval '30 days' then
    v_row.strikes := 0;
  end if;

  if v_now - v_row.window_started_at >= interval '24 hours' then
    v_row.window_started_at := v_now;
    v_row.request_count := 0;
  end if;

  if v_row.request_count >= 5 then
    v_row.strikes := v_row.strikes + 1;
    v_minutes := case
      when v_row.strikes = 1 then 60
      when v_row.strikes = 2 then 120
      when v_row.strikes = 3 then 240
      when v_row.strikes = 4 then 480
      else 1440
    end;

    update public.auth_email_guard
    set strikes = v_row.strikes,
        blocked_until = v_now + make_interval(mins => v_minutes),
        last_violation_at = v_now,
        updated_at = v_now
    where email_hash = p_email_hash and action_type = v_action;

    return jsonb_build_object(
      'allowed', false,
      'reason', 'email_limit_exceeded',
      'retry_after_seconds', v_minutes * 60,
      'message', 'استهلكت الحد المسموح وهو 5 رسائل خلال 24 ساعة لهذا البريد. تم إيقاف هذا النوع من الرسائل لمدة '
        || case when v_minutes = 60 then '60 دقيقة.'
                when v_minutes = 120 then 'ساعتين.'
                when v_minutes = 240 then '4 ساعات.'
                when v_minutes = 480 then '8 ساعات.'
                else '24 ساعة.' end
    );
  end if;

  update public.auth_email_guard
  set window_started_at = v_row.window_started_at,
      request_count = v_row.request_count + 1,
      strikes = v_row.strikes,
      blocked_until = null,
      updated_at = v_now
  where email_hash = p_email_hash and action_type = v_action;

  return jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, 4 - v_row.request_count)
  );
end;
$function$;

revoke all on function public.consume_auth_email_attempt(text, text) from public, anon, authenticated;
grant execute on function public.consume_auth_email_attempt(text, text) to service_role;