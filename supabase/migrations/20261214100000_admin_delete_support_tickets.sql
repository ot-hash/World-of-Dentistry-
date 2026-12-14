-- Allow only platform administrators to permanently delete support tickets.
-- Replies are removed by the existing ON DELETE CASCADE foreign key.
DROP POLICY IF EXISTS "Admins delete support tickets" ON public.support_tickets;
CREATE POLICY "Admins delete support tickets"
ON public.support_tickets
FOR DELETE
TO authenticated
USING (public.is_admin());

GRANT DELETE ON TABLE public.support_tickets TO authenticated;

-- Remove notifications that point to a ticket when an administrator deletes it,
-- so users are not sent to a ticket that no longer exists.
CREATE OR REPLACE FUNCTION public.cleanup_support_ticket_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  DELETE FROM public.notifications
  WHERE metadata->>'ticket_id' = OLD.id::text;
  RETURN OLD;
END;
$function$;

REVOKE ALL ON FUNCTION public.cleanup_support_ticket_notifications() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS support_ticket_delete_cleanup ON public.support_tickets;
CREATE TRIGGER support_ticket_delete_cleanup
BEFORE DELETE ON public.support_tickets
FOR EACH ROW
EXECUTE FUNCTION public.cleanup_support_ticket_notifications();
