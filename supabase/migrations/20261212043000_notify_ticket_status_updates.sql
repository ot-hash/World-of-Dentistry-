CREATE OR REPLACE FUNCTION public.notify_support_ticket_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE admin_user record;
DECLARE ticket_owner uuid;
BEGIN
  IF TG_TABLE_NAME='support_tickets' AND TG_OP='INSERT' THEN
    FOR admin_user IN SELECT p.id FROM public.profiles p WHERE p.role='admin' LOOP
      INSERT INTO public.notifications(user_id,title,message,type,is_read,metadata)
      VALUES(admin_user.id,'بلاغ دعم جديد','وصلت تذكرة مساعدة جديدة: '||NEW.subject,'support_ticket_new',false,
        jsonb_build_object('ticket_id',NEW.id,'created_by',NEW.created_by,'category',NEW.category));
    END LOOP;
    RETURN NEW;
  ELSIF TG_TABLE_NAME='support_tickets' AND TG_OP='UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.notifications(user_id,title,message,type,is_read,metadata)
      VALUES(NEW.created_by,'تحديث حالة تذكرة الدعم','تم تحديث حالة تذكرتك إلى: '||
        CASE NEW.status WHEN 'open' THEN 'مفتوحة' WHEN 'in_progress' THEN 'قيد المراجعة' WHEN 'resolved' THEN 'تم الحل' ELSE 'مغلقة' END,
        'support_ticket_status',false,jsonb_build_object('ticket_id',NEW.id,'status',NEW.status));
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME='support_ticket_replies' AND TG_OP='INSERT' THEN
    SELECT t.created_by INTO ticket_owner FROM public.support_tickets t WHERE t.id=NEW.ticket_id;
    IF NEW.sender_role='admin' THEN
      INSERT INTO public.notifications(user_id,title,message,type,is_read,metadata)
      VALUES(ticket_owner,'رد جديد من إدارة Dental World','ردت الإدارة على تذكرة الدعم الخاصة بك.','support_ticket_reply',false,
        jsonb_build_object('ticket_id',NEW.ticket_id,'reply_id',NEW.id));
    ELSE
      FOR admin_user IN SELECT p.id FROM public.profiles p WHERE p.role='admin' LOOP
        INSERT INTO public.notifications(user_id,title,message,type,is_read,metadata)
        VALUES(admin_user.id,'رد على تذكرة دعم','أضاف صاحب التذكرة رداً جديداً.','support_ticket_user_reply',false,
          jsonb_build_object('ticket_id',NEW.ticket_id,'reply_id',NEW.id,'created_by',ticket_owner));
      END LOOP;
    END IF;
    UPDATE public.support_tickets SET updated_at=now() WHERE id=NEW.ticket_id;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.notify_support_ticket_events() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS support_ticket_status_notify ON public.support_tickets;
CREATE TRIGGER support_ticket_status_notify AFTER UPDATE OF status ON public.support_tickets
FOR EACH ROW EXECUTE FUNCTION public.notify_support_ticket_events();