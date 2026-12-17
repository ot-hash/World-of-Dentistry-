alter table public.reviews add column if not exists appointment_id uuid references public.appointments(id) on delete set null;
create unique index if not exists reviews_one_per_appointment_idx on public.reviews(appointment_id) where appointment_id is not null;
drop policy if exists "Patients review dentists after completed appointments" on public.reviews;
create policy "Patients review dentists after completed appointments"
on public.reviews for insert to authenticated
with check (
  patient_id = auth.uid()
  and appointment_id is not null
  and exists (
    select 1 from public.appointments a
    where a.id = reviews.appointment_id
      and a.patient_id = auth.uid()
      and a.dentist_id = reviews.dentist_id
      and a.status = 'completed'
  )
);
