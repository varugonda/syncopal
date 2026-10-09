# Syncopals

Mobile-first progressive web app for nurses to manage schedules and compare them with friends and unit groups.

## Stack

- **Next.js** (App Router) + TypeScript + Tailwind
- **Postgres** via Neon or Railway (Drizzle ORM)
- **Auth.js** (credentials email/password)
- **Serwist** PWA (installable, offline cache, Web Push)
- **Tesseract.js** classical OCR + calendar-grid parser (no LLM)

## Setup

1. Create a Postgres database (Neon or Railway) and copy the connection string.

2. Apply the schema:

```bash
psql "$DATABASE_URL" -f drizzle/0000_init.sql
```

Or with Drizzle Kit after setting `DATABASE_URL`:

```bash
npm run db:push
```

3. Copy env vars:

```bash
cp .env.local.example .env.local
```

Set `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -base64 32`), and optionally VAPID keys for push.

4. Install & run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Features

- Auth + profiles (hospital / unit)
- Manual day entry with rich shift types
- Month / week calendar
- Screenshot upload → Tesseract OCR → review → save
- Friend invites via code, groups, multi-user compare overlay
- Find free-together days
- Privacy: full details vs busy/free vs hidden (per friend)
- PWA install + offline shift cache / sync queue
- Web Push for friend requests
- Google Calendar: connect from Profile and working shifts appear on a Syncopals calendar

## Deploy

- App: Vercel
- Database: Neon or Railway Postgres

Set `DATABASE_URL`, `AUTH_SECRET`, and `AUTH_URL` (your production URL) in the host environment. For Google Calendar, also set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (see `.env.local.example`).
