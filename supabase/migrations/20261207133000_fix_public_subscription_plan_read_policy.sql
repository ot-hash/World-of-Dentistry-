-- Allow public registration pages to read active subscription plans.
-- Keep admin visibility of inactive plans through the existing admin management policy.
drop policy if exists "Active plans are publicly readable" on public.subscription_plans;

create policy "Active plans are publicly readable"
on public.subscription_plans
for select
to anon, authenticated
using (is_active = true);
