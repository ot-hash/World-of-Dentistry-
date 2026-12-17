-- Temporary compatibility guard: the currently deployed production
-- frontend still reads clinic address/phone from the clinics table.
-- Restore table SELECT until the matching frontend release is coordinated.
-- Reapply column-level restrictions in a later release migration.
grant select on table public.clinics to anon, authenticated;
