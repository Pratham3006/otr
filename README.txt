OUTREACHOS — FREELANCE OUTREACH ANALYTICS

Deploy to Vercel:
1. Create a folder containing index.html, styles.css and app.js.
2. Push the folder to a GitHub repository.
3. In Vercel, choose Add New > Project and import that repository.
4. Framework Preset: Other.
5. Build Command: leave blank.
6. Output Directory: . (or leave default if Vercel detects static files).
7. Click Deploy.

You can also use Vercel CLI from this folder:
  npm i -g vercel
  vercel
  vercel --prod

Privacy:
- No Gmail integration. The app does not connect to, read, send, delete or modify emails.
- Records are stored in browser localStorage on the device/browser used.
- Data is not synced between devices or users.
- Export CSV/JSON backups regularly. Clearing browser storage will erase local records.

Data:
- Dashboard starts with no fake metrics or sample leads.
- Log each sent email/reply/bounce manually or import CSV.
- CSV templates are downloadable in Import & Settings.
- Email sent count = number of outbound activity records.
- Prospects contacted = unique prospect IDs/email addresses with outbound activity.

LEADS (CSV) + SUPABASE DATABASE
The "Leads (CSV)" page stores uploaded CSV rows in a hosted Supabase (Postgres) database.
Each lead gets a status dropdown: Pending, Success (you spoke to them), Could not contact (yellow), Failed (red), plus a notes field.
Everything else in the app (prospects, activity) still uses browser localStorage.

One-time setup:
1. Create a free project at https://supabase.com.
2. Dashboard > SQL Editor > New query: paste supabase-schema.sql and click Run.
3. Dashboard > Authentication > Users > Add user: create your email + password.
   (Optional but recommended: Authentication > Sign In / Providers > turn off "Allow new users to sign up".)
4. Dashboard > Project Settings > API: copy the Project URL and the anon public key.
5. Vercel > your project > Settings > Environment Variables: add
     SUPABASE_URL       = the Project URL
     SUPABASE_ANON_KEY  = the anon public key
   (see .env.example). The page api/config.js serves these two values to the browser.
   Never use the service_role key.
6. Redeploy on Vercel. Open Leads, sign in, upload your tracker.
   Local testing: copy .env.example to .env.local, then run "vercel dev" (opening index.html directly will not load the env vars).

Upload notes:
- Upload your Excel tracker (.xlsx) or a CSV. For Excel, a dialog lists every sheet; tick the ones to import.
  Each sheet becomes a campaign, and EVERY ROW becomes its own prospect with all of its columns kept.
- Title rows above the header row are skipped automatically.
- If a sheet has a "Call Status" (or "Status") column holding Pending/Success/Could not contact/Failed, it is used as the starting status.
  A "Notes" column becomes the starting note. Other "Status" values stay as normal data columns.
- The arrow button on each row opens all of that prospect's details.
- "Export CSV" downloads the filtered prospects with their current call status and notes.
- Row Level Security ensures only your signed-in account can read or change the rows.
