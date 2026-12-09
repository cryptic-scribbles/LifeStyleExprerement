# 100 Day Year Tracker

A mobile-first, installable PWA for three 100-day challenges, their breaks, and a permanent year-by-year record.

## Run locally

```sh
npm install
npm run dev
```

The app works immediately in local-only mode and stores your data on this device. To enable account sign-in and sync between devices, create a Supabase project, run [`supabase/migration.sql`](./supabase/migration.sql) in its SQL editor, then create `.env.local`:

```sh
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Restart the dev server and create an account in the app. Offline changes are saved locally and uploaded when a connection is available. The Supabase table is private to the signed-in user; daily records are never deleted by the app.

## Build and publish

```sh
npm run build
```

Deploy the generated `dist/` folder to any static HTTPS host (for example, Vercel, Netlify, or Cloudflare Pages). Configure the same Supabase environment variables in the host's project settings. HTTPS is required for installation and service-worker support. The web app manifest and service worker make the app installable and cache its app shell for offline use.

## Data backup

Use **Settings → Export backup** to download a full JSON archive or a daily-record CSV. Importing JSON merges records instead of removing existing entries. Keep a backup in addition to hosted sync.
