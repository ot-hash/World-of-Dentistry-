-- Support tickets, scoped patient blocks, platform suspensions, and richer admin notifications.
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_reason text,
  ADD COLUMN IF NOT EXISTS suspended_until timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_by uuid REFERENCES auth.users(id);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_role text NOT NULL CHECK (created_role IN ('patient','dentist')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 4 AND 140),
  category text NOT NULL DEFAULT 'general',
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_tickets_created_by_idx ON public.support_tickets(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON public.support_tickets(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_ticket_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('patient','dentist','admin')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_ticket_replies_ticket_idx ON public.support_ticket_replies(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS public.user_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dentist_id uuid REFERENCES public.dentists(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('dentist_patient','platform')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id),
  CHECK (blocker_user_id <> blocked_user_id),
  CHECK ((scope='dentist_patient' AND dentist_id IS NOT NULL) OR (scope='platform' AND dentist_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_active_dentist_pair_idx
  ON public.user_blocks(dentist_id, blocked_user_id)
  WHERE scope='dentist_patient' AND revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_active_platform_idx
  ON public.user_blocks(blocked_user_id)
  WHERE scope='platform' AND revoked_at IS NULL;

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ticket creators and admins read tickets" ON public.support_tickets;
CREATE POLICY "Ticket creators and admins read tickets" ON public.support_tickets
FOR SELECT TO authenticated USING (created_by=(SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "Patients and dentists create own tickets" ON public.support_tickets;
CREATE POLICY "Patients and dentists create own tickets" ON public.support_tickets
FOR INSERT TO authenticated WITH CHECK (
  created_by=(SELECT auth.uid())
  AND created_role IN ('patient','dentist')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role=created_role AND coalesce(p.is_suspended,false)=false)
);

DROP POLICY IF EXISTS "Admins update support tickets" ON public.support_tickets;
CREATE POLICY "Admins update support tickets" ON public.support_tickets
FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Ticket participants read replies" ON public.support_ticket_replies;
CREATE POLICY "Ticket participants read replies" ON public.support_ticket_replies
FOR SELECT TO authenticated USING (
  public.is_admin() OR EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id=ticket_id AND t.created_by=(SELECT auth.uid()))
);

DROP POLICY IF EXISTS "Ticket participants reply" ON public.support_ticket_replies;
CREATE POLICY "Ticket participants reply" ON public.support_ticket_replies
FOR INSERT TO authenticated WITH CHECK (
  sender_id=(SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.support_tickets t ON t.id=ticket_id
    WHERE p.id=(SELECT auth.uid())
      AND p.role=sender_role
      AND coalesce(p.is_suspended,false)=false
      AND (p.role='admin' OR (t.created_by=p.id AND t.status NOT IN ('resolved','closed')))
  )
);

DROP POLICY IF EXISTS "Users read relevant blocks" ON public.user_blocks;
CREATE POLICY "Users read relevant blocks" ON public.user_blocks
FOR SELECT TO authenticated USING (
  blocker_user_id=(SELECT auth.uid())
  OR blocked_user_id=(SELECT auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Dentists create scoped patient blocks" ON public.user_blocks;
CREATE POLICY "Dentists create scoped patient blocks" ON public.user_blocks
FOR INSERT TO authenticated WITH CHECK (
  scope='dentist_patient'
  AND blocker_user_id=(SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.dentists d WHERE d.id=dentist_id AND d.user_id=(SELECT auth.uid()))
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=blocked_user_id AND p.role='patient' AND coalesce(p.is_suspended,false)=false)
);

DROP POLICY IF EXISTS "Admins manage platform blocks" ON public.user_blocks;
CREATE POLICY "Admins manage platform blocks" ON public.user_blocks
FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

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
  END IF;
  IF TG_TABLE_NAME='support_ticket_replies' AND TG_OP='INSERT' THEN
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
  RETURN COALESCE(NEW,OLD);
END;
$function$;

DROP TRIGGER IF EXISTS support_ticket_created_notify ON public.support_tickets;
CREATE TRIGGER support_ticket_created_notify AFTER INSERT ON public.support_tickets
FOR EACH ROW EXECUTE FUNCTION public.notify_support_ticket_events();
DROP TRIGGER IF EXISTS support_ticket_reply_notify ON public.support_ticket_replies;
CREATE TRIGGER support_ticket_reply_notify AFTER INSERT ON public.support_ticket_replies
FOR EACH ROW EXECUTE FUNCTION public.notify_support_ticket_events();

CREATE OR REPLACE FUNCTION public.guard_new_ticket_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE ticket_owner uuid;
DECLARE ticket_status text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.sender_id AND coalesce(p.is_suspended,false)=true
    AND (p.suspended_until IS NULL OR p.suspended_until>now())) THEN
    RAISE EXCEPTION 'Account is suspended';
  END IF;
  SELECT t.created_by,t.status INTO ticket_owner,ticket_status FROM public.support_tickets t WHERE t.id=NEW.ticket_id;
  IF NOT public.is_admin() AND (ticket_owner IS DISTINCT FROM NEW.sender_id OR ticket_status IN ('resolved','closed')) THEN
    RAISE EXCEPTION 'Ticket is not available for replies';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS guard_new_ticket_message_trigger ON public.support_ticket_replies;
CREATE TRIGGER guard_new_ticket_message_trigger BEFORE INSERT ON public.support_ticket_replies
FOR EACH ROW EXECUTE FUNCTION public.guard_new_ticket_message();

CREATE OR REPLACE FUNCTION public.guard_new_appointment_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE patient_user uuid;
DECLARE dentist_user uuid;
DECLARE target_dentist uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.sender_id AND coalesce(p.is_suspended,false)=true
    AND (p.suspended_until IS NULL OR p.suspended_until>now())) THEN
    RAISE EXCEPTION 'Account is suspended';
  END IF;
  SELECT a.patient_id,d.user_id,a.dentist_id INTO patient_user,dentist_user,target_dentist
  FROM public.appointments a JOIN public.dentists d ON d.id=a.dentist_id
  WHERE a.id=NEW.appointment_id AND a.status NOT IN ('rejected','cancelled');
  IF patient_user IS NULL THEN RAISE EXCEPTION 'Appointment conversation is unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.scope='platform' AND b.blocked_user_id IN (patient_user,dentist_user)
    AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>now())) THEN
    RAISE EXCEPTION 'A participant account is suspended';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.scope='dentist_patient' AND b.dentist_id=target_dentist
    AND b.blocked_user_id=patient_user AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>now())) THEN
    RAISE EXCEPTION 'This patient has been blocked by the dentist';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS guard_new_appointment_message_trigger ON public.appointment_messages;
CREATE TRIGGER guard_new_appointment_message_trigger BEFORE INSERT ON public.appointment_messages
FOR EACH ROW EXECUTE FUNCTION public.guard_new_appointment_message();

CREATE OR REPLACE FUNCTION public.validate_new_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.is_admin() AND NEW.patient_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'You can only book appointments for yourself';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.patient_id AND coalesce(p.is_suspended,false)=true
    AND (p.suspended_until IS NULL OR p.suspended_until>now())) THEN
    RAISE EXCEPTION 'Account is suspended';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.scope='platform' AND b.blocked_user_id=NEW.patient_id
    AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>now())) THEN
    RAISE EXCEPTION 'Patient account is suspended';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.scope='dentist_patient' AND b.dentist_id=NEW.dentist_id
    AND b.blocked_user_id=NEW.patient_id AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>now())) THEN
    RAISE EXCEPTION 'This patient has been blocked by the dentist';
  END IF;
  IF EXISTS (SELECT 1 FROM public.dentists d WHERE d.id=NEW.dentist_id AND d.user_id=NEW.patient_id) THEN
    RAISE EXCEPTION 'Dentists cannot book appointments with themselves';
  END IF;
  IF NOT public.is_admin() AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.patient_id AND p.role='dentist') THEN
    RAISE EXCEPTION 'Dentist accounts cannot book appointments as patients';
  END IF;
  IF NEW.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'New appointments must have pending status'; END IF;
  IF (NEW.appointment_date+NEW.appointment_time) <= (now() AT TIME ZONE 'Africa/Tripoli') THEN
    RAISE EXCEPTION 'Appointment must be in the future';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dentists d JOIN public.clinics c ON c.id=d.clinic_id
    WHERE d.id=NEW.dentist_id AND d.is_approved=true AND d.is_active=true
      AND d.clinic_id=NEW.clinic_id AND c.is_active=true
  ) THEN RAISE EXCEPTION 'Dentist or clinic is not available for booking'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dentist_working_hours h
    WHERE h.dentist_id=NEW.dentist_id AND h.is_active=true
      AND h.day_of_week=EXTRACT(DOW FROM NEW.appointment_date)::integer
      AND NEW.appointment_time>=h.start_time
      AND NEW.appointment_time+make_interval(mins=>h.slot_duration_minutes)<=h.end_time
      AND h.slot_duration_minutes>0
      AND MOD(EXTRACT(EPOCH FROM (NEW.appointment_time-h.start_time))::integer/60,h.slot_duration_minutes)=0
  ) THEN RAISE EXCEPTION 'Selected time is outside the dentist working schedule'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_dentist_new_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE dentist_user uuid;
DECLARE dentist_label text;
DECLARE patient_label text;
DECLARE clinic_label text;
DECLARE admin_user record;
BEGIN
  SELECT d.user_id,d.full_name,c.name INTO dentist_user,dentist_label,clinic_label
  FROM public.dentists d LEFT JOIN public.clinics c ON c.id=d.clinic_id WHERE d.id=NEW.dentist_id;
  SELECT COALESCE(p.full_name,'مريض') INTO patient_label FROM public.profiles p WHERE p.id=NEW.patient_id;
  IF dentist_user IS NOT NULL THEN
    INSERT INTO public.notifications(user_id,appointment_id,title,message,type,is_read,metadata)
    VALUES(dentist_user,NEW.id,'حجز جديد','طلب من '||patient_label||' بتاريخ '||NEW.appointment_date::text||' الساعة '||NEW.appointment_time::text,
      'appointment_new',false,jsonb_build_object('patient_name',patient_label,'dentist_name',dentist_label,'clinic_name',clinic_label,
      'appointment_date',NEW.appointment_date,'appointment_time',NEW.appointment_time));
  END IF;
  FOR admin_user IN SELECT p.id FROM public.profiles p WHERE p.role='admin' LOOP
    INSERT INTO public.notifications(user_id,appointment_id,title,message,type,is_read,metadata)
    VALUES(admin_user.id,NEW.id,'طلب حجز جديد على المنصة',
      'المريض: '||patient_label||' · الطبيب: '||COALESCE(dentist_label,'غير محدد')||' · العيادة: '||COALESCE(clinic_label,'غير محددة')||
      ' · '||NEW.appointment_date::text||' '||NEW.appointment_time::text,
      'admin_appointment_new',false,jsonb_build_object('patient_name',patient_label,'dentist_name',dentist_label,
      'clinic_name',clinic_label,'appointment_date',NEW.appointment_date,'appointment_time',NEW.appointment_time));
  END LOOP;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON public.support_tickets, public.support_ticket_replies, public.user_blocks FROM anon;
GRANT SELECT,INSERT,UPDATE ON public.support_tickets TO authenticated;
GRANT SELECT,INSERT ON public.support_ticket_replies TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.user_blocks TO authenticated;
