# Dental World — starter project

A responsive Arabic/English dental discovery and appointment-request web app built with React, TypeScript, Vite and Supabase.

## What is included
- Premium responsive landing page with Arabic/English toggle and RTL support.
- Clinic discovery cards, city filter and text search.
- Appointment request dialog.
- Supabase Auth sign-in UI (requires project configuration).
- Supabase SQL schema for profiles, clinics, dentists, services, appointments, reviews and support messages.
- Row Level Security policies as a starting security baseline.

## Run locally
1. Install Node.js (LTS) on your computer.
2. Extract this folder.
3. Open a terminal in the folder and run `npm install`.
4. Copy `.env.example` to `.env`.
5. Add your Supabase project URL and publishable/anon key to `.env`.
6. Run `npm run dev` and open the local URL shown in the terminal.

## Connect Supabase
1. Create a Supabase project.
2. Open **SQL Editor** in Supabase and run `supabase/schema.sql`.
3. In Supabase **Project Settings → API**, copy the Project URL and publishable/anon key into `.env`.
4. In **Authentication → URL Configuration**, add your deployed site URL to Site URL and Redirect URLs.
5. Sign up the first administrator through Supabase Auth, then copy that user's UUID from Authentication → Users.
6. In SQL Editor run:
   `update public.profiles set role = 'admin' where id = 'YOUR-AUTH-USER-UUID';`

Never put the Supabase `service_role` secret in frontend code. Only use the publishable/anon key in `VITE_SUPABASE_ANON_KEY`.

## Important current limitations
- Clinic cards are clearly marked sample/demo data in the interface. Replace them with real clinic records before public launch.
- Appointment submission is wired to the `appointments` table, but the current preview flow allows guest requests. For a production launch, decide the exact patient identity and phone-verification process, then tighten the insert policy and connect the patient account flow.
- The current sign-in dialog is a starter; invitation-only dentist onboarding, admin screens, clinic owner dashboards, messaging, notification delivery, reviews moderation, and full appointment management are planned next modules, not yet implemented.
- WhatsApp/SMS OTP, email delivery, maps/geocoding and push notifications may involve third-party services and costs.
- Have the RLS policies and privacy workflow reviewed before storing real patient data. Avoid collecting diagnoses or sensitive medical details in free-text fields.

## Deploy
The project can be deployed to Vercel or another static hosting provider after the Supabase environment variables are set. Build command: `npm run build`; output directory: `dist`.
