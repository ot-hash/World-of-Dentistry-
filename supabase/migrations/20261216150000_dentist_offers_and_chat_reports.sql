-- Dentist-managed public offers and private chat moderation reports.
create table if not exists public.dentist_offers (
  id uuid primary key default gen_random_uuid(),
  dentist_id uuid not null references public.dentists(id) on delete cascade,
  service_name text not null check (char_length(btrim(service_name)) between 2 and 100),
  description text check (description is null or char_length(description) <= 500),
  original_price numeric(10,2) not null check (original_price > 0),
  offer_price numeric(10,2) not null check (offer_price >= 0 and offer_price < original_price),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dentist_offers_valid_period check (ends_at > starts_at)
);
create index if not exists dentist_offers_public_active_idx
  on public.dentist_offers (is_active, starts_at, ends_at, dentist_id);

alter table public.dentist_offers enable row level security;
drop policy if exists "Public read current dentist offers" on public.dentist_offers;
create policy "Public read current dentist offers"
on public.dentist_offers for select to anon, authenticated
using (
  is_active = true and starts_at <= now() and ends_at > now()
  and exists (
    select 1 from public.dentists d
    join public.clinics c on c.id = d.clinic_id
    where d.id = dentist_offers.dentist_id
      and d.is_approved = true and d.is_active = true and c.is_active = true
  )
);
drop policy if exists "Dentists read own offers" on public.dentist_offers;
create policy "Dentists read own offers"
on public.dentist_offers for select to authenticated
using (exists (select 1 from public.dentists d where d.id = dentist_offers.dentist_id and d.user_id = (select auth.uid())));
drop policy if exists "Dentists manage own offers" on public.dentist_offers;
create policy "Dentists manage own offers"
on public.dentist_offers for all to authenticated
using (exists (select 1 from public.dentists d where d.id = dentist_offers.dentist_id and d.user_id = (select auth.uid())))
with check (exists (select 1 from public.dentists d where d.id = dentist_offers.dentist_id and d.user_id = (select auth.uid())));
drop policy if exists "Admins manage dentist offers" on public.dentist_offers;
create policy "Admins manage dentist offers"
on public.dentist_offers for all to authenticated
using (is_admin()) with check (is_admin());

create or replace function public.set_dentist_offer_updated_at()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists set_dentist_offer_updated_at on public.dentist_offers;
create trigger set_dentist_offer_updated_at
before update on public.dentist_offers
for each row execute function public.set_dentist_offer_updated_at();

create table if not exists public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  message_id uuid references public.appointment_messages(id) on delete set null,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 80),
  details text check (details is null or char_length(details) <= 1500),
  status text not null default 'pending' check (status in ('pending','reviewed','actioned','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  constraint chat_reports_distinct_users check (reporter_user_id <> reported_user_id)
);
create index if not exists chat_reports_status_created_idx
  on public.chat_reports (status, created_at desc);
create index if not exists chat_reports_appointment_idx
  on public.chat_reports (appointment_id, created_at desc);

alter table public.chat_reports enable row level security;
drop policy if exists "Participants submit chat reports" on public.chat_reports;
create policy "Participants submit chat reports"
on public.chat_reports for insert to authenticated
with check (
  reporter_user_id = (select auth.uid())
  and public.is_appointment_participant(appointment_id)
  and exists (
    select 1 from public.appointments a
    join public.dentists d on d.id = a.dentist_id
    where a.id = chat_reports.appointment_id
      and (
        (a.patient_id = (select auth.uid()) and d.user_id = chat_reports.reported_user_id)
        or (d.user_id = (select auth.uid()) and a.patient_id = chat_reports.reported_user_id)
      )
  )
  and (
    message_id is null
    or exists (
      select 1 from public.appointment_messages m
      where m.id = chat_reports.message_id and m.appointment_id = chat_reports.appointment_id
    )
  )
);
drop policy if exists "Admins read chat reports" on public.chat_reports;
create policy "Admins read chat reports"
on public.chat_reports for select to authenticated using (is_admin());
drop policy if exists "Admins update chat reports" on public.chat_reports;
create policy "Admins update chat reports"
on public.chat_reports for update to authenticated
using (is_admin()) with check (is_admin());

create or replace function public.notify_admins_of_chat_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, message, type, appointment_id, metadata)
  select p.id,
         'بلاغ جديد عن محادثة',
         'تم استلام بلاغ جديد عن محتوى في محادثة موعد. افتح لوحة الإدارة لمراجعته.',
         'chat_report',
         new.appointment_id,
         jsonb_build_object('chat_report_id', new.id, 'status', new.status)
  from public.profiles p
  where p.role = 'admin';
  return new;
end;
$$;
drop trigger if exists notify_admins_of_chat_report on public.chat_reports;
create trigger notify_admins_of_chat_report
after insert on public.chat_reports
for each row execute function public.notify_admins_of_chat_report();

grant select on public.dentist_offers to anon, authenticated;
grant insert, update, delete on public.dentist_offers to authenticated;
grant select, insert, update on public.chat_reports to authenticated;
