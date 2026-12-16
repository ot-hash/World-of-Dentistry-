drop policy if exists "Admins read reported chat messages" on public.appointment_messages;
create policy "Admins read reported chat messages"
on public.appointment_messages for select to authenticated
using (
  is_admin()
  and exists (
    select 1 from public.chat_reports r
    where r.message_id = appointment_messages.id
  )
);
