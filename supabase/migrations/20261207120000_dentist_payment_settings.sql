create table if not exists public.dentist_payment_settings (
  id boolean primary key default true check (id = true),
  bank_name text,
  account_name text,
  account_number text,
  wallet_name text,
  wallet_number text,
  transfer_instructions text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.dentist_payment_settings enable row level security;

drop policy if exists "Public can read dentist payment instructions"
  on public.dentist_payment_settings;
create policy "Public can read dentist payment instructions"
  on public.dentist_payment_settings
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins manage dentist payment instructions"
  on public.dentist_payment_settings;
create policy "Admins manage dentist payment instructions"
  on public.dentist_payment_settings
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on public.dentist_payment_settings from anon, authenticated;
grant select on public.dentist_payment_settings to anon, authenticated;
grant insert, update, delete on public.dentist_payment_settings to authenticated;

insert into public.dentist_payment_settings (id)
values (true)
on conflict (id) do nothing;
