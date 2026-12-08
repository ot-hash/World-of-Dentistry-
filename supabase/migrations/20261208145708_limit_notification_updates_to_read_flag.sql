-- Users may acknowledge their own notifications, but must not rewrite
-- notification content, recipient, appointment reference, or timestamps.
revoke update on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;
