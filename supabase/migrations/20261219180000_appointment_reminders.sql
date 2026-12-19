-- Appointment reminders: patient + dentist, 24 hours and 1 hour before confirmed appointments.
-- This migration is intentionally additive. It does not modify appointments or existing notification triggers.

-- Supabase recommends installing pg_cron in pg_catalog and granting the postgres role
-- access to the cron schema so it can manage and execute scheduled jobs.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create table if not exists public.appointment_reminder_dispatches (
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  appointment_date date not null,
  appointment_time time without time zone not null,
  reminder_type text not null check (reminder_type in ('24h', '1h')),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  dispatched_at timestamptz not null default now(),
  constraint appointment_reminder_dispatches_pkey
    primary key (appointment_id, appointment_date, appointment_time, reminder_type, recipient_user_id)
);

alter table public.appointment_reminder_dispatches enable row level security;
revoke all on table public.appointment_reminder_dispatches from public, anon, authenticated, service_role;

create or replace function public.dispatch_appointment_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dispatched integer := 0;
begin
  with due_recipients as (
    select
      a.id as appointment_id,
      a.appointment_date,
      a.appointment_time,
      recipient.user_id as recipient_user_id,
      recipient.recipient_role,
      reminder.reminder_type
    from public.appointments a
    join public.dentists d on d.id = a.dentist_id
    cross join lateral (
      values
        (a.patient_id, 'patient'::text),
        (d.user_id, 'dentist'::text)
    ) as recipient(user_id, recipient_role)
    cross join (
      values
        ('24h'::text, interval '24 hours'),
        ('1h'::text, interval '1 hour')
    ) as reminder(reminder_type, reminder_interval)
    where a.status = 'confirmed'
      and recipient.user_id is not null
      and ((a.appointment_date + a.appointment_time) at time zone 'Africa/Tripoli') > now()
      and (
        (a.appointment_date + a.appointment_time) at time zone 'Africa/Tripoli'
      ) - reminder.reminder_interval <= now()
      -- If the scheduler was temporarily offline, do not send the old 24-hour reminder
      -- at the same time as the one-hour reminder.
      and (
        reminder.reminder_type <> '24h'
        or ((a.appointment_date + a.appointment_time) at time zone 'Africa/Tripoli') > now() + interval '1 hour'
      )
      and (
        reminder.reminder_type <> '1h'
        or ((a.appointment_date + a.appointment_time) at time zone 'Africa/Tripoli') <= now() + interval '1 hour'
      )
  ),
  newly_dispatched as (
    insert into public.appointment_reminder_dispatches (
      appointment_id,
      appointment_date,
      appointment_time,
      reminder_type,
      recipient_user_id
    )
    select
      appointment_id,
      appointment_date,
      appointment_time,
      reminder_type,
      recipient_user_id
    from due_recipients
    on conflict do nothing
    returning appointment_id, appointment_date, appointment_time, reminder_type, recipient_user_id
  )
  insert into public.notifications (
    user_id,
    appointment_id,
    title,
    message,
    type,
    is_read,
    created_at,
    metadata
  )
  select
    sent.recipient_user_id,
    sent.appointment_id,
    case
      when sent.reminder_type = '24h' and due.recipient_role = 'patient' then 'تذكير بموعدك غداً'
      when sent.reminder_type = '1h' and due.recipient_role = 'patient' then 'تذكير بموعدك بعد ساعة'
      when sent.reminder_type = '24h' then 'تذكير بموعد قادم غداً'
      else 'تذكير بموعد قادم بعد ساعة'
    end,
    case
      when due.recipient_role = 'patient' then
        'لديك موعد لدى الطبيب بتاريخ ' || to_char(sent.appointment_date, 'DD/MM/YYYY')
        || ' الساعة ' || to_char(sent.appointment_time, 'HH24:MI') || '. نتمنى لك زيارة موفقة.'
      else
        'لديك موعد مع أحد المرضى بتاريخ ' || to_char(sent.appointment_date, 'DD/MM/YYYY')
        || ' الساعة ' || to_char(sent.appointment_time, 'HH24:MI') || '.'
    end,
    case
      when sent.reminder_type = '24h' then 'appointment_reminder_24h'
      else 'appointment_reminder_1h'
    end,
    false,
    now(),
    jsonb_build_object(
      'reminder_type', sent.reminder_type,
      'appointment_date', sent.appointment_date,
      'appointment_time', sent.appointment_time
    )
  from newly_dispatched sent
  join due_recipients due
    on due.appointment_id = sent.appointment_id
   and due.appointment_date = sent.appointment_date
   and due.appointment_time = sent.appointment_time
   and due.reminder_type = sent.reminder_type
   and due.recipient_user_id = sent.recipient_user_id;

  get diagnostics v_dispatched = row_count;
  return v_dispatched;
end;
$function$;

revoke all on function public.dispatch_appointment_reminders() from public, anon, authenticated;

-- Supabase Cron replaces an existing job when cron.schedule is called with the same name.
select cron.schedule(
  'dental-world-appointment-reminders',
  '* * * * *',
  $cron$select public.dispatch_appointment_reminders();$cron$
);

comment on table public.appointment_reminder_dispatches is
  'Idempotency ledger for appointment reminder notifications; one dispatch per recipient, appointment slot and reminder offset.';
