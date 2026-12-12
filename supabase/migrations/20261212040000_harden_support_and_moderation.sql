REVOKE ALL ON FUNCTION public.guard_new_appointment_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_new_ticket_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_support_ticket_events() FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS profiles_suspended_by_idx ON public.profiles(suspended_by);
CREATE INDEX IF NOT EXISTS support_ticket_replies_sender_id_idx ON public.support_ticket_replies(sender_id);
CREATE INDEX IF NOT EXISTS user_blocks_blocker_user_id_idx ON public.user_blocks(blocker_user_id);
CREATE INDEX IF NOT EXISTS user_blocks_revoked_by_idx ON public.user_blocks(revoked_by);