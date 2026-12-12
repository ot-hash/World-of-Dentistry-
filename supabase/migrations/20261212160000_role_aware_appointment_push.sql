alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_key;

alter table public.push_subscriptions
  add constraint push_subscriptions_user_endpoint_key unique (user_id, endpoint);

create or replace function public.notify_appointment_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dentist_user_id uuid;
  v_actor uuid;
  v_patient_actor boolean := false;
  v_dentist_actor boolean := false;
  v_patient_title text;
  v_patient_message text;
  v_dentist_title text;
  v_dentist_message text;
  v_event text;
  admin_user record;
begin
  if new.status is not distinct from old.status
     and new.appointment_date is not distinct from old.appointment_date
     and new.appointment_time is not distinct from old.appointment_time then
    return new;
  end if;

  select d.user_id into v_dentist_user_id
  from public.dentists d where d.id = new.dentist_id;

  v_actor := auth.uid();
  v_patient_actor := v_actor is not null and v_actor = new.patient_id;
  v_dentist_actor := v_actor is not null and v_actor = v_dentist_user_id;

  v_event := case
    when new.status is distinct from old.status then new.status
    when new.appointment_date is distinct from old.appointment_date
      or new.appointment_time is distinct from old.appointment_time then 'date_time_changed'
    else 'updated'
  end;

  v_patient_title := null;
  v_patient_message := null;
  v_dentist_title := null;
  v_dentist_message := null;

  if new.status = 'confirmed' and old.status = 'rescheduled' and v_patient_actor then
    v_dentist_title := 'وافق المريض على الموعد البديل';
    v_dentist_message := 'وافق المريض على الموعد البديل بتاريخ ' || new.appointment_date::text
      || ' الساعة ' || to_char(new.appointment_time, 'HH24:MI') || '.';
  elsif new.status = 'cancelled' and v_patient_actor then
    v_dentist_title := 'إلغاء حجز من المريض';
    v_dentist_message := 'قام المريض بإلغاء الحجز بتاريخ ' || new.appointment_date::text
      || ' الساعة ' || to_char(new.appointment_time, 'HH24:MI') || '.';
  elsif v_dentist_actor or (not v_patient_actor and not v_dentist_actor) then
    if new.status = 'confirmed' then
      v_patient_title := 'تم تأكيد موعدك';
      v_patient_message := 'وافق الطبيب على حجزك بتاريخ ' || new.appointment_date::text
        || ' الساعة ' || to_char(new.appointment_time, 'HH24:MI') || '.';
    elsif new.status = 'rejected' then
      v_patient_title := 'تم رفض الحجز';
      v_patient_message := 'عذراً، لم يتمكن الطبيب من قبول طلب الحجز. يمكنك اختيار موعد آخر.';
    elsif new.status = 'rescheduled' then
      v_patient_title := 'اقترح الطبيب موعداً بديلاً';
      v_patient_message := 'اقترح الطبيب موعداً جديداً بتاريخ ' || new.appointment_date::text
        || ' الساعة ' || to_char(new.appointment_time, 'HH24:MI') || '. يرجى مراجعة حسابك.';
    elsif new.status = 'cancelled' then
      v_patient_title := 'تم إلغاء الموعد';
      v_patient_message := 'تم إلغاء موعدك. يرجى مراجعة حسابك لمزيد من التفاصيل.';
    elsif new.status = 'completed' then
      v_patient_title := 'تم إكمال موعدك';
      v_patient_message := 'تم تسجيل الموعد كمكتمل. نتمنى لك دوام الصحة.';
    elsif new.appointment_date is distinct from old.appointment_date
       or new.appointment_time is distinct from old.appointment_time then
      v_patient_title := 'تغيير موعد الحجز';
      v_patient_message := 'تم تحديث موعدك إلى ' || new.appointment_date::text
        || ' الساعة ' || to_char(new.appointment_time, 'HH24:MI') || '.';
    else
      v_patient_title := 'تحديث على حجزك';
      v_patient_message := 'تم تحديث حالة حجزك. يرجى مراجعة حسابك.';
    end if;
  end if;

  if v_patient_title is not null then
    insert into public.notifications
      (user_id, appointment_id, title, message, type, is_read, created_at, metadata)
    values
      (new.patient_id, new.id, v_patient_title, v_patient_message,
       case new.status
         when 'confirmed' then 'appointment_confirmed'
         when 'rejected' then 'appointment_rejected'
         when 'rescheduled' then 'appointment_rescheduled'
         when 'cancelled' then 'appointment_cancelled'
         when 'completed' then 'appointment_completed'
         else 'appointment_updated'
       end, false, now(), jsonb_build_object('event', v_event));
  end if;

  if v_dentist_user_id is not null and v_dentist_title is not null then
    insert into public.notifications
      (user_id, appointment_id, title, message, type, is_read, created_at, metadata)
    values
      (v_dentist_user_id, new.id, v_dentist_title, v_dentist_message,
       case when new.status = 'cancelled' then 'appointment_cancelled_by_patient'
            else 'appointment_reschedule_accepted' end,
       false, now(), jsonb_build_object('event', v_event));
  end if;

  for admin_user in select p.id from public.profiles p where p.role = 'admin'
  loop
    insert into public.notifications
      (user_id, appointment_id, title, message, type, is_read, created_at, metadata)
    values
      (admin_user.id, new.id, 'تحديث على حجز بالمنصة',
       'تم تحديث الحجز رقم ' || left(new.id::text, 8) || ' إلى الحالة: '
       || coalesce(new.status, 'غير محددة') || ' · ' || new.appointment_date::text
       || ' ' || to_char(new.appointment_time, 'HH24:MI'),
       'admin_appointment_status_changed', false, now(),
       jsonb_build_object('event', v_event, 'actor_id', v_actor, 'status', new.status));
  end loop;

  return new;
end;
$function$;
