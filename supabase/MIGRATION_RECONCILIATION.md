# Supabase migration reconciliation — 2026-12-08

## Current verified state

- Remote Supabase migration history contains **45 applied entries** as of 2026-12-08.
- The repository migration directory contains **18 SQL files** on `chatgpt/dental-world-review-dec03`.
- Only **8 of the 18 local filenames have an exact version match** in remote history. This is a filename/version observation, not proof that the SQL contents are identical to the applied remote migrations.
- Three local historical files share the same version prefix `20261207150000`; this makes the local migration folder unsafe for CLI replay until resolved.
- The live database has **16 public base tables**. RLS is enabled on all 16 (verified in the preceding security review; the latest catalog inventory also confirms 16 public tables).
- The administrator, one subscription plan, and one payment-settings row must be preserved.
- The live database was queried read-only for columns, defaults, nullability, constraints, indexes, RLS policies, triggers, and function definitions. The SQL result was too large for one response to be safely treated as a complete export; it is not yet a versioned, complete schema snapshot.

## Remote migration history (45 applied)

| Version | Remote migration name |
|---|---|
| 20261203152600 | save_patient_phone_from_signup |
| 20261203204240 | clinic_applications_and_safe_personal_deletion |
| 20261203231225 | create_private_appointment_chat |
| 20261203231402 | harden_appointment_chat_participant_access |
| 20261203231431 | restrict_chat_participant_helper |
| 20261203232549 | notify_users_on_appointment_chat_messages |
| 20261205132418 | dentist_registration_clinic_name_city |
| 20261205143041 | make_dentist_license_optional |
| 20261205193608 | restrict_client_execution_of_internal_security_definer_functions |
| 20261205194047 | secure_appointment_rescheduling_and_patient_actions |
| 20261205194141 | reserve_rescheduled_slots_and_notify_both_participants |
| 20261205194222 | expose_privacy_safe_dentist_slot_availability |
| 20261205194336 | index_appointment_relations_and_optimize_appointment_rls |
| 20261205195744 | add_private_appointment_archives |
| 20261205200016 | allow_chat_for_cancelled_appointments |
| 20261206213656 | serialize_clinic_subscription_approvals |
| 20261206213759 | optimize_auth_rls_policy_initplans |
| 20261207132924 | fix_public_subscription_plan_read_policy |
| 20261207175710 | add_receipt_sha256_to_dentist_registration |
| 20261207191143 | sync_dentist_application_review_and_payment_state |
| 20261208084558 | add_foreign_key_performance_indexes |
| 20261208093417 | legal_consent_audit_and_signup_guard |
| 20261208093608 | secure_legal_acceptance_as_invoker |
| 20261208093640 | tighten_legal_consent_validation |
| 20261208093706 | combine_legal_acceptance_read_policy |
| 20261208094038 | allow_admin_assign_clinic_before_subscription_activation |
| 20261208094227 | keep_legacy_payment_review_signature |
| 20261208094430 | finalize_selected_clinic_owner_assignment |
| 20261208094650 | preserve_dentist_receipt_access_on_clinic_assignment |
| 20261208094820 | restrict_legal_acceptance_trigger_function |
| 20261208103937 | require_completed_appointment_for_reviews |
| 20261208104030 | allow_dentist_applicants_to_read_own_payment_status |
| 20261208104135 | protect_dentist_primary_key_from_self_update |
| 20261208105007 | make_clinic_application_review_atomic |
| 20261208105149 | fix_clinic_application_review_trim_calls |
| 20261208131617 | prevent_accepting_expired_rescheduled_appointments |
| 20261208131849 | run_clinic_application_review_as_invoker |
| 20261208132122 | preserve_hidden_clinic_state_when_approving_dentists |
| 20261208133223 | protect_pending_subscription_duration |
| 20261208144258 | secure_server_receipt_submissions |
| 20261208144619 | restrict_registration_inserts_to_verified_server |
| 20261208145043 | revoke_anon_access_to_private_tables |
| 20261208145708 | limit_notification_updates_to_read_flag |
| 20261208145848 | bind_chat_images_to_message_appointment |
| 20261208145923 | restrict_chat_messages_to_read_and_insert |

## Local migration files (18)

| Local file | Version relationship / current disposition |
|---|---|
| `20261203152600_save_patient_phone_from_signup.sql` | Exact remote version match; content still requires semantic comparison |
| `20261206210000_security_hardening.sql` | No exact remote version; composite/hardening snapshot, map statements individually |
| `20261206233000_clinic_ownership_and_chat_access.sql` | No exact remote version; composite snapshot, map statements individually |
| `20261207010000_serialize_subscription_approvals.sql` | No exact remote version; likely related by name to remote 20261206213656, but do not rename without content/history proof |
| `20261207013000_optimize_auth_rls_policy_initplans.sql` | No exact remote version; likely related by name to remote 20261206213759, but do not rename without content/history proof |
| `20261207120000_dentist_payment_settings.sql` | No exact remote version identified; trace whether it was applied outside migration history |
| `20261207133000_fix_public_subscription_plan_read_policy.sql` | Name corresponds to remote 20261207132924; version mismatch requires verification |
| `20261207150000_add_receipt_sha256_to_dentist_registration.sql` | Duplicate local version prefix; name corresponds to remote 20261207175710, but content must be compared |
| `20261207150000_dentist_subscription_registration.sql` | Duplicate local version prefix; no exact remote version match identified |
| `20261207150000_harden_dentist_application_approval.sql` | Duplicate local version prefix; no exact remote version match identified |
| `20261207194500_sync_dentist_application_review_and_payment_state.sql` | Name corresponds to remote 20261207191143; version mismatch requires verification |
| `20261208133223_protect_pending_subscription_duration.sql` | Exact remote version match; note the later composite receipt migration repeats this trigger definition |
| `20261208144258_secure_server_receipt_submissions.sql` | Exact remote version match; content must still be compared with the applied migration |
| `20261208144619_restrict_registration_inserts_to_verified_server.sql` | Exact remote version match |
| `20261208145043_revoke_anon_access_to_private_tables.sql` | Exact remote version match |
| `20261208145708_limit_notification_updates_to_read_flag.sql` | Exact remote version match |
| `20261208145848_bind_chat_images_to_message_appointment.sql` | Exact remote version match |
| `20261208145923_restrict_chat_messages_to_read_and_insert.sql` | Exact remote version match |

## Important safety restriction

**Do not run `supabase db reset`, recreate the project from the current migration folder, or apply the folder to a fresh production database yet.** The tracked migration set is not a complete, verified rebuild of the current remote schema.

Do not rename, delete, or renumber the three duplicate-prefix files merely to make the CLI accept the folder. A renamed version can falsely imply that a local file is the exact SQL already recorded remotely.

## Recovery work still required

1. Recover the original SQL for all 45 remote migration entries where possible, preferably from commit history, deployment artifacts, or migration source records.
2. Compare recovered SQL against the live catalog object-by-object: tables/columns, constraints, indexes, policies, functions and grants, triggers, storage buckets/policies, extensions, and realtime publication membership.
3. Identify local statements that were executed directly outside migration history and separate those from actual remote migration files.
4. Reconstruct a chronological, unique migration chain from verified SQL only. Preserve the original applied history; do not fabricate missing historical files.
5. Test the reconstructed chain against a disposable development database and compare its resulting schema with the live inventory.
6. Only after the clean rebuild is demonstrably equivalent should the repository be treated as the authoritative migration source.

## Work completed in this continuation

- Re-read the Supabase operating/security guidance.
- Re-queried the live remote migration history and confirmed 45 entries.
- Enumerated all 18 local SQL files from the working branch.
- Queried the live public catalog for table columns, constraints and indexes, and separately inventoried RLS policies, triggers and function metadata/definitions.
- No schema DDL, data mutation, migration application, project reset, or Production deployment was performed.

No production database reset or project recreation has been performed during this review.


## Additional recovery findings (continuation)

### Git history search

- Reviewed the repository's recent commit history and inspected the initial upload commit `bb528eaea3dfecf152ccc693baf841f01888d200`.
- The initial README refers to `supabase/schema.sql`, but that file is **not present in the initial commit tree** (the GitHub contents API returns 404 at that commit). The initial upload diff contains the README and app bootstrap files, not a database schema SQL file.
- Therefore, the starter README reference is not a recoverable source of truth for the current database. Do not assume that a baseline schema file exists in repository history.
- Recent commits inspected were predominantly frontend changes (authentication, remember-me, session timeout) and did not recover the missing remote migration SQL.

### Expanded live catalog checks

A new read-only inventory confirmed:

- **16 public base tables; all 16 have RLS enabled.**
- **44 public RLS policies.**
- **16 public triggers.**
- **32 public functions** (including overloaded signatures and the internal `rls_auto_enable` event-trigger function).
- The live catalog contains the current unique active-slot index on appointments and receipt/payment deduplication indexes. These are part of the actual live schema and must be represented in any future rebuild.
- Realtime publication membership and storage bucket metadata were queried alongside indexes; preserve those settings when reconstructing the project.

### Function ACL review item

The catalog shows `protect_dentist_admin_fields()` is a trigger-returning function with default PUBLIC execute ACL, unlike most trigger-only functions whose execute ACL is restricted. PostgreSQL trigger-returning functions cannot be invoked as ordinary SQL functions, so this observation alone does **not** demonstrate an exploitable route. Record it for the final ACL normalization pass; do not change grants ad hoc while migration history is unreconciled.

### Current recovery decision

The missing initial schema file plus the incomplete mapping means the next safe action is to continue building a verifiable, object-level live schema inventory and source mapping. No new schema change should be made solely to make the migration folder appear complete.


## Operational pre-release audit — 2026-12-08 (read-only)

### Verified live configuration

- Supabase project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.
- Public base tables: 16; RLS enabled on all 16.
- Public RLS policies: 44.
- Storage buckets:
  - `clinic-images`: public, 5 MiB limit, JPEG/PNG/WebP.
  - `doctor-images`: public, 5 MiB limit, JPEG/PNG/WebP.
  - `dental-chat-images`: private, 10 MiB limit, JPEG/PNG/WebP.
  - `subscription-receipts`: private, 10 MiB limit, JPEG/PNG/WebP/PDF.
- Realtime publication currently includes `appointment_messages`, `appointments`, `clinic_subscriptions`, `dentist_applications`, `notifications`, and `subscription_payment_requests`.
- Private tables `profiles`, `appointments`, `appointment_messages`, `appointment_archives`, `clinic_applications`, `dentist_applications`, `notifications`, and `subscription_payment_requests` have no direct `anon SELECT` grant; authenticated SELECT remains subject to RLS.
- Current preserved records: one Auth user/profile (the administrator), one subscription plan, and one payment-settings row.
- The `submit-payment-receipt` Edge Function is ACTIVE with JWT verification enabled. Its source verifies the caller with `auth.getUser`, validates ownership/path, file size and magic bytes, calculates SHA-256 server-side, and submits through service-role RPCs. No live receipt HTTP invocation was performed in this audit.

### Security and performance findings

- Supabase issue checks completed for security, performance, and health.
- One external-facing SECURITY DEFINER warning is `get_dentist_booked_slots(uuid,date)`. Its reviewed definition has an empty search_path, returns only appointment times, and requires an approved/active dentist and active clinic. It is intentionally callable by anon so visitors can see occupied slots before sign-in; do not revoke this without replacing the public availability flow.
- Seven authenticated SECURITY DEFINER warnings correspond to guarded admin/ownership helper operations. Reviewed admin RPC bodies explicitly call `is_admin()` before privileged review actions; helper functions require authenticated context or are used by RLS. Keep these grants unless a replacement access path is implemented and tested.
- The leaked-password protection advisor remains outstanding. It is an Auth dashboard configuration and is not exposed by the connected Supabase tools in this session.
- Sixteen multiple-permissive-policy findings are performance warnings caused by overlapping admin, owner, patient, dentist, and public access paths. Do not merge or remove policies mechanically: their OR semantics must be preserved, then tested with separate anon, patient, dentist, clinic-owner, and admin identities.
- Twelve unused-index notices are informational while the cleaned database has almost no workload; do not drop these indexes before real usage data exists.

### Frontend and Vercel verification

- Latest Preview deployment: `dpl_2fGaWAzFk9atL5Kie7g6kn315a81`, commit `fba555b13d4331df04aeb358d4838b58f8c0bee7`, state `READY`.
- Build log shows `tsc -b && vite build`, Vite build success, and deployment completion.
- Vercel has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured for both Production and Preview; current frontend source still contains the project URL and publishable key as literals, so those Vercel variables are not currently the source of the client configuration.
- Auth source uses the current app origin for signup and password-reset redirects, requires legal consent in patient and dentist registration, and implements remember-me storage. Actual delivery of confirmation/reset emails and real multi-role auth flows remain unverified.

### Explicit remaining release blockers

1. Configure and verify custom SMTP, confirmation email, resend, and password-reset delivery. The connected tools do not expose Supabase Auth SMTP settings; no SMTP secret was read or changed.
2. Enable leaked-password protection if the project's plan/settings support it; this setting is not accessible through the connected tools.
3. Run end-to-end tests with separate patient, dentist, clinic-owner, and admin accounts for signup, confirmation, reset, booking, rescheduling, cancellation, chat/image privacy, subscription receipt submission, admin approval/rejection, and clinic assignment.
4. Complete policy-overlap review with role-based tests before any policy consolidation.
5. Reconcile the incomplete local migration history before any fresh rebuild or database reset.

No database DDL, user data, SMTP settings, Auth configuration, Production deployment, or subscription/payment settings were changed during this operational audit.
