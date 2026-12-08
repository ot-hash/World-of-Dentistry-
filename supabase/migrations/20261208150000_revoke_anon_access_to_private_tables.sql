-- Keep public catalog/schedule/payment settings readable, but remove direct
-- anonymous table privileges from private user, appointment and application data.
revoke all privileges on table
  public.appointment_archives,
  public.appointment_messages,
  public.appointments,
  public.clinic_applications,
  public.dentist_applications,
  public.profiles
from anon;
