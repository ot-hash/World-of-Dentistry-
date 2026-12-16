-- Date-bounded dentist working hours. Legacy weekly schedules stay valid.
ALTER TABLE public.dentist_working_hours
  ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT DATE '2000-01-01',
  ADD COLUMN IF NOT EXISTS end_date date NOT NULL DEFAULT DATE '2099-12-31';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dentist_working_hours'::regclass
      AND conname = 'dentist_working_hours_valid_date_range'
  ) THEN
    ALTER TABLE public.dentist_working_hours
      ADD CONSTRAINT dentist_working_hours_valid_date_range
      CHECK (start_date <= end_date);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS dentist_working_hours_active_date_lookup
  ON public.dentist_working_hours (dentist_id, is_active, start_date, end_date, day_of_week);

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

  -- Serialize booking attempts per patient so simultaneous requests cannot bypass the one-booking rule.
  IF NOT public.is_admin() THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.patient_id::text, 0));
    IF EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.patient_id = NEW.patient_id
        AND a.status IN ('pending', 'confirmed', 'rescheduled')
    ) THEN
      RAISE EXCEPTION 'You already have an active appointment. You can book again after it is completed, cancelled, or rejected.';
    END IF;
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
      AND NEW.appointment_date BETWEEN h.start_date AND h.end_date
      AND h.day_of_week=EXTRACT(DOW FROM NEW.appointment_date)::integer
      AND NEW.appointment_time>=h.start_time
      AND NEW.appointment_time+make_interval(mins=>h.slot_duration_minutes)<=h.end_time
      AND h.slot_duration_minutes>0
      AND MOD(EXTRACT(EPOCH FROM (NEW.appointment_time-h.start_time))::integer/60,h.slot_duration_minutes)=0
  ) THEN RAISE EXCEPTION 'Selected time is outside the dentist working schedule'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_appointment_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_is_dentist boolean;
  v_is_patient boolean;
begin
  if public.is_admin() then
    return new;
  end if;

  select exists (
    select 1 from public.dentists d
    where d.id = old.dentist_id
      and d.user_id = (select auth.uid())
  ) into v_is_dentist;

  v_is_patient := old.patient_id = (select auth.uid());

  if v_is_dentist then
    if new.id is distinct from old.id
       or new.patient_id is distinct from old.patient_id
       or new.dentist_id is distinct from old.dentist_id
       or new.clinic_id is distinct from old.clinic_id
       or new.notes is distinct from old.notes
       or new.created_at is distinct from old.created_at then
      raise exception 'Dentists cannot change appointment ownership or patient details';
    end if;

    -- A dentist may propose a different time only after accepting the request.
    if old.status = 'confirmed'
       and new.status = 'rescheduled'
       and (
         new.appointment_date is distinct from old.appointment_date
         or new.appointment_time is distinct from old.appointment_time
       ) then
      if (new.appointment_date + new.appointment_time)
           <= (now() at time zone 'Africa/Tripoli') then
        raise exception 'Rescheduled appointment must be in the future';
      end if;

      if not exists (
        select 1
        from public.dentist_working_hours h
        where h.dentist_id = old.dentist_id
          and h.is_active = true
          and new.appointment_date between h.start_date and h.end_date
          and h.day_of_week = extract(dow from new.appointment_date)::integer
          and new.appointment_time >= h.start_time
          and new.appointment_time + make_interval(mins => h.slot_duration_minutes) <= h.end_time
          and h.slot_duration_minutes > 0
          and mod(
            extract(epoch from (new.appointment_time - h.start_time))::integer / 60,
            h.slot_duration_minutes
          ) = 0
      ) then
        raise exception 'Proposed time is outside the dentist working schedule';
      end if;

      return new;
    end if;

    if new.appointment_date is distinct from old.appointment_date
       or new.appointment_time is distinct from old.appointment_time then
      raise exception 'Only an accepted appointment may be rescheduled';
    end if;

    if old.status = 'pending' and new.status in ('confirmed', 'rejected') then
      return new;
    end if;

    if old.status = 'confirmed' and new.status = 'completed' then
      return new;
    end if;

    raise exception 'Invalid appointment status transition for dentist';
  end if;

  if v_is_patient then
    if new.id is distinct from old.id
       or new.patient_id is distinct from old.patient_id
       or new.dentist_id is distinct from old.dentist_id
       or new.clinic_id is distinct from old.clinic_id
       or new.appointment_date is distinct from old.appointment_date
       or new.appointment_time is distinct from old.appointment_time
       or new.notes is distinct from old.notes
       or new.created_at is distinct from old.created_at then
      raise exception 'Patients cannot change appointment details';
    end if;

    if old.status in ('pending', 'confirmed', 'rescheduled')
       and new.status = 'cancelled' then
      return new;
    end if;

    if old.status = 'rescheduled' and new.status = 'confirmed' then
      if (new.appointment_date + new.appointment_time)
           <= (now() at time zone 'Africa/Tripoli') then
        raise exception 'The proposed appointment time has already passed';
      end if;

      return new;
    end if;

    raise exception 'Invalid appointment status transition for patient';
  end if;

  raise exception 'Not authorized to update this appointment';
end;
$function$
