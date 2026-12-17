-- Keep clinic phone and exact address out of public/authenticated table reads.
-- Public directory pages use only non-sensitive clinic fields.
create or replace function public.get_admin_clinics()
returns table (
  id uuid,
  name text,
  city text,
  address text,
  phone text,
  image_url text,
  owner_user_id uuid,
  is_active boolean,
  is_registration_draft boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.name, c.city, c.address, c.phone, c.image_url,
         c.owner_user_id, c.is_active, c.is_registration_draft, c.created_at
  from public.clinics c
  where public.is_admin()
  order by c.created_at desc;
$$;

create or replace function public.get_clinic_private_contact(p_clinic_id uuid)
returns table (
  address text,
  phone text,
  city text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.address, c.phone, c.city
  from public.clinics c
  where c.id = p_clinic_id
    and (
      public.is_admin()
      or c.owner_user_id = auth.uid()
      or exists (
        select 1
        from public.appointments a
        where a.clinic_id = c.id
          and a.patient_id = auth.uid()
          and a.status in ('confirmed', 'completed')
      )
    );
$$;

revoke all on function public.get_admin_clinics() from public, anon;
revoke all on function public.get_clinic_private_contact(uuid) from public, anon;
grant execute on function public.get_admin_clinics() to authenticated;
grant execute on function public.get_clinic_private_contact(uuid) to authenticated;

revoke select (address, phone) on public.clinics from anon, authenticated;
