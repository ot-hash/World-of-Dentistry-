-- All dentist applications and subscription payment requests must pass through
-- the authenticated receipt-verification Edge Function. Admin review remains RPC-based.
revoke insert on public.dentist_applications from anon, authenticated;
drop policy if exists "Users submit dentist applications" on public.dentist_applications;

drop policy if exists "Clinic owners submit payment requests" on public.subscription_payment_requests;
