drop policy if exists "Patients delete own terminal appointments" on public.appointments;
create policy "Patients delete own terminal appointments"
on public.appointments for delete to authenticated
using (patient_id = auth.uid() and status in ('completed','cancelled','rejected'));

drop policy if exists "Dentists delete own terminal appointments" on public.appointments;
create policy "Dentists delete own terminal appointments"
on public.appointments for delete to authenticated
using (
  status in ('completed','cancelled','rejected')
  and exists (
    select 1 from public.dentists d
    where d.id = appointments.dentist_id
      and d.user_id = auth.uid()
  )
);
