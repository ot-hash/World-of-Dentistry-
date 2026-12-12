create table if not exists public.auth_email_guard (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  strikes integer not null default 0 check (strikes >= 0),
  blocked_until timestamptz,
  last_violation_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.auth_email_guard enable row level security;
revoke all on table public.auth_email_guard from anon, authenticated, public;

create or replace function public.consume_auth_email_attempt(p_email_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.auth_email_guard%rowtype;
  v_now timestamptz := now();
  v_minutes integer;
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid email fingerprint';
  end if;

  insert into public.auth_email_guard(email_hash)
  values (p_email_hash)
  on conflict (email_hash) do nothing;

  select * into v_row
  from public.auth_email_guard
  where email_hash = p_email_hash
  for update;

  if v_row.blocked_until is not null and v_row.blocked_until > v_now then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'temporarily_blocked',
      'retry_after_seconds', greatest(1, ceil(extract(epoch from (v_row.blocked_until - v_now)))::integer)
    );
  end if;

  if v_row.last_violation_at is not null and v_row.last_violation_at < v_now - interval '30 days' then
    v_row.strikes := 0;
  end if;

  if v_now - v_row.window_started_at >= interval '24 hours' then
    v_row.window_started_at := v_now;
    v_row.request_count := 0;
  end if;

  if v_row.request_count >= 3 then
    v_row.strikes := v_row.strikes + 1;
    v_minutes := case
      when v_row.strikes = 1 then 10
      when v_row.strikes = 2 then 30
      when v_row.strikes = 3 then 60
      else 1440
    end;
    update public.auth_email_guard
    set strikes = v_row.strikes,
        blocked_until = v_now + make_interval(mins => v_minutes),
        last_violation_at = v_now,
        updated_at = v_now
    where email_hash = p_email_hash;

    return jsonb_build_object(
      'allowed', false,
      'reason', 'email_limit_exceeded',
      'retry_after_seconds', v_minutes * 60,
      'message', 'تم بلوغ الحد الأقصى لرسائل هذا البريد خلال 24 ساعة. حاول لاحقاً.'
    );
  end if;

  update public.auth_email_guard
  set window_started_at = v_row.window_started_at,
      request_count = v_row.request_count + 1,
      strikes = v_row.strikes,
      blocked_until = null,
      updated_at = v_now
  where email_hash = p_email_hash;

  return jsonb_build_object('allowed', true, 'remaining', greatest(0, 2 - v_row.request_count));
end;
$$;

revoke all on function public.consume_auth_email_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_auth_email_attempt(text) to service_role;
