# Supabase migration reconciliation — 2026-12-08

## Current verified state

- Remote Supabase migration history contains 45 applied entries as of 2026-12-08.
- The repository currently contains 18 SQL migration files.
- The repository files are not a one-to-one representation of the remote migration history. Some files are composite snapshots, while several remote migration entries do not have a clearly matching standalone source file.
- Three historical SQL files still share the same version prefix `20261207150000`; Supabase migration versions must be unique before using the CLI migration workflow.
- The remote database currently has RLS enabled on all 16 public tables.
- Private user, appointment, message, archive, and application tables no longer grant direct table privileges to `anon`.
- The remote database contains one administrator profile, one subscription plan, and one payment-settings row. These records must be preserved.

## Important safety restriction

**Do not run `supabase db reset`, recreate the project from the current migration folder, or apply the folder to a fresh production database yet.** The tracked migration set is not a complete, verified rebuild of the current remote schema.

## Recovery work still required

1. Recover or reconstruct the SQL for every remote migration entry that is not represented by a source migration.
2. Compare each recovered definition against the live database: tables, constraints, indexes, policies, functions, triggers, grants, storage buckets, and storage policies.
3. Consolidate historical composite migrations and assign unique, chronological version numbers.
4. Test a clean database rebuild in a disposable development project before treating the repository migrations as authoritative.

No production database reset or project recreation was performed during this review.
