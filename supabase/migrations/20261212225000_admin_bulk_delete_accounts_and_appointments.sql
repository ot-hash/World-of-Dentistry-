create or replace function public.admin_bulk_delete_records(
  p_user_ids uuid[] default '{}'::uuid[],
  p_appointment_ids uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_ids uuid[];
  v_dentist_ids uuid[];
  v_ticket_ids uuid[];
  v_application_ids uuid[];
  v_deleted_accounts integer := 0;
  v_deleted_appointments integer := 0;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception 'admin_only';
  end if;

  select coalesce(array_agg(p.id), '{}'::uuid[])
    into v_user_ids
  from public.profiles p
  where p.id = any(coalesce(p_user_ids, '{}'::uuid[]))
    and p.role in ('dentist', 'patient')
    and p.id <> auth.uid();

  select coalesce(array_agg(d.id), '{}'::uuid[])
    into v_dentist_ids
  from public.dentists d
  where d.user_id = any(v_user_ids);

  select coalesce(array_agg(t.id), '{}'::uuid[])
    into v_ticket_ids
  from public.support_tickets t
  where t.created_by = any(v_user_ids);

  select coalesce(array_agg(a.id), '{}'::uuid[])
    into v_application_ids
  from public.dentist_applications a
  where a.user_id = any(v_user_ids);

  delete from public.subscription_payment_requests r
  where r.submitted_by = any(v_user_ids)
     or r.application_id = any(v_application_ids);

  delete from public.support_ticket_replies r
  where r.sender_id = any(v_user_ids)
     or r.ticket_id = any(v_ticket_ids);

  delete from public.support_tickets t
  where t.created_by = any(v_user_ids);

  delete from public.clinic_applications a
  where a.user_id = any(v_user_ids);

  delete from public.dentist_applications a
  where a.user_id = any(v_user_ids);

  delete from public.user_blocks b
  where b.blocker_user_id = any(v_user_ids)
     or b.blocked_user_id = any(v_user_ids)
     or b.dentist_id = any(v_dentist_ids);

  delete from public.reviews r
  where r.patient_id = any(v_user_ids)
     or r.dentist_id = any(v_dentist_ids);

  delete from public.appointment_messages m
  where m.sender_id = any(v_user_ids);

  delete from public.appointments a
  where a.id = any(coalesce(p_appointment_ids, '{}'::uuid[]))
     or a.patient_id = any(v_user_ids)
     or a.dentist_id = any(v_dentist_ids);
  get diagnostics v_deleted_appointments = row_count;

  delete from public.appointment_archives ar
  where ar.user_id = any(v_user_ids);

  delete from public.notifications n
  where n.user_id = any(v_user_ids);

  delete from public.push_subscriptions ps
  where ps.user_id = any(v_user_ids);

  delete from public.legal_acceptances la
  where la.user_id = any(v_user_ids);

  update public.clinics c
  set owner_user_id = null, is_active = false
  where c.owner_user_id = any(v_user_ids);

  delete from auth.users u
  where u.id = any(v_user_ids);
  get diagnostics v_deleted_accounts = row_count;

  delete from public.profiles p
  where p.id = any(v_user_ids);

  return jsonb_build_object(
    'success', true,
    'deleted_accounts', v_deleted_accounts,
    'deleted_appointments', v_deleted_appointments
  );
end;
$function$;

revoke all on function public.admin_bulk_delete_records(uuid[], uuid[]) from public;
grant execute on function public.admin_bulk_delete_records(uuid[], uuid[]) to authenticated;
