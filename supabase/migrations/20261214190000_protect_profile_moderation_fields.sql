create or replace function public.protect_profile_moderation_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if not public.is_admin()
     and (
       new.is_suspended is distinct from old.is_suspended
       or new.suspended_reason is distinct from old.suspended_reason
       or new.suspended_until is distinct from old.suspended_until
       or new.suspended_by is distinct from old.suspended_by
     ) then
    raise exception 'Only administrators can change account suspension fields';
  end if;
  return new;
end;
$function$;

drop trigger if exists protect_profile_moderation_fields_trigger on public.profiles;
create trigger protect_profile_moderation_fields_trigger
before update on public.profiles
for each row execute function public.protect_profile_moderation_fields();

revoke all on function public.protect_profile_moderation_fields() from public, anon, authenticated;
