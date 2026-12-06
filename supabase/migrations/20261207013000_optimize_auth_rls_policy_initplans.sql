-- Evaluate auth.uid() once per statement instead of once per row in these RLS policies.
alter policy "Users read own clinic applications"
on public.clinic_applications
using (user_id = (select auth.uid()));

alter policy "Users submit clinic applications"
on public.clinic_applications
with check (user_id = (select auth.uid()) and status = 'pending');

alter policy "Dentists update own profile"
on public.dentists
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

alter policy "Users delete own notifications"
on public.notifications
using (user_id = (select auth.uid()));

alter policy "Users read own notifications"
on public.notifications
using (user_id = (select auth.uid()));

alter policy "Users update own notifications"
on public.notifications
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

alter policy "Users read own profile"
on public.profiles
using (id = (select auth.uid()));

alter policy "Users update own profile"
on public.profiles
using (id = (select auth.uid()))
with check (id = (select auth.uid()) and role = 'patient');

alter policy "Patients write own reviews"
on public.reviews
with check (patient_id = (select auth.uid()));
