# 100 Day Year Tracker

A mobile-first, installable PWA for three 100-day challenges, their breaks, and a permanent year-by-year record.

## Run locally

```sh
npm install
npm run dev
```

The app works immediately in local-only mode and stores your data on this device. To enable account sign-in and sync between devices:

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/migration.sql`](./supabase/migration.sql). It creates the private per-user data table and enables Realtime updates.
3. Copy the project's **Project URL** and **publishable/anon key** into `.env.local`:

```sh
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Restart the dev server and create an account in the app. Deploy the site to a public HTTPS address, then sign into that **same account on that same site** from your phone and computer. The responsive site fits both screens; the shared account syncs changes between them in real time. Offline changes are saved locally and uploaded when a connection is available. The table is private to the signed-in user; daily records are never deleted by the app. Never use a Supabase service-role/secret key in the browser app.

## Build and publish

```sh
npm run build
```

Deploy the generated `dist/` folder to any static HTTPS host (for example, Vercel, Netlify, or Cloudflare Pages). Configure the same Supabase environment variables in the host's project settings. HTTPS is required for installation and service-worker support. The web app manifest and service worker make the app installable and cache its app shell for offline use.

## Self-host on Ubuntu with Docker

The included [deploy-ubuntu.sh](./deploy-ubuntu.sh) installs Docker Engine when needed, builds the static app, and serves it behind Caddy with automatic HTTPS:

1. Point a domain's DNS A/AAAA record at your Ubuntu server. Allow inbound TCP ports 80 and 443 in the hosting-provider firewall. The script opens those ports in UFW if it is active.
2. Clone this repository onto the server (for a private repository, configure an SSH deploy key or other GitHub access first), then run the script from the clone:

   ```sh
   sudo apt-get update && sudo apt-get install -y git
   git clone git@github.com:cryptic-scribbles/LifeStyleExprerement.git
   cd LifeStyleExprerement
   sudo bash deploy-ubuntu.sh tracker.example.com
   ```

3. Enter your Supabase project URL and publishable/anon key when prompted. Use a Supabase instance reachable over HTTPS—hosted Supabase or a separately self-hosted Supabase deployment. Run the SQL migration, then add `https://tracker.example.com` to that project's Auth Site URL and Redirect URLs.

The script deploys the **website**, not the Supabase database. Without Supabase, each device stores data only in its own browser and there is no cross-device sync. In this Vite app, `VITE_` values are compiled into the public frontend; only use the Supabase publishable/anon key, never a service-role key. Re-run the script to rebuild and restart after pulling app updates.

## Data backup

Use **Settings → Export backup** to download a full JSON archive or a daily-record CSV. Importing JSON merges records instead of removing existing entries. Keep a backup in addition to hosted sync.

## Privacy

The app makes no analytics requests and uses system fonts rather than contacting a third-party font service. Local-only mode keeps tracker records in this browser. Supabase sync currently stores the signed-in user's tracker JSON as readable database content protected by row-level security; for end-to-end privacy, add client-side encryption before enabling sync. Anyone with the encryption recovery key can decrypt the data, so keep that key separate from the server and backups.
