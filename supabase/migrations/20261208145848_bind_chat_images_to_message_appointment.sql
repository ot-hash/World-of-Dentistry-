-- Bind every chat attachment to the exact appointment and sender of its message.
-- The private Storage policies still control whether the referenced object can be read.
alter table public.appointment_messages
  add constraint appointment_messages_image_path_scope
  check (
    image_path is null
    or image_path ~ (
      '^' || appointment_id::text || '/' || sender_id::text ||
      '/[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$'
    )
  );
