drop policy if exists "Admins view only reported chat images" on storage.objects;
create policy "Admins view only reported chat images"
on storage.objects for select to authenticated
using (
  bucket_id = 'dental-chat-images'
  and public.is_admin()
  and exists (
    select 1
    from public.appointment_messages m
    join public.chat_reports r on r.message_id = m.id
    where m.image_path = storage.objects.name
  )
);
