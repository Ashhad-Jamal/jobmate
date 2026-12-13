# JobMate

Paste any job post and get a tailored application. JobMate compares the job with your CV, gives a match score, lists the skills you're missing, suggests CV improvements, and writes an application email you can send from your own Gmail with your CV attached.

Built for job seekers in Pakistan, where many jobs are shared on Facebook, WhatsApp and in newspapers and simply say "email your CV to ...".

> Work in progress. A full README with screenshots and architecture is coming.

## How it works

1. Create an account with email and password, and upload your CV (PDF). The text is extracted on the server.
2. Paste a job post (text, or a link to a public job page).
3. The AI (Google Gemini) returns a match score, matching and missing skills, and CV tips as JSON, which is validated before it's saved.
4. One click writes a tailored application email. After connecting Gmail once (send-only permission), "Send with my CV attached" sends it from your own account with the CV PDF attached, and marks the job as applied. "Open in Gmail" (no attachment) still works without connecting.
5. Every job is saved in a tracker: saved, applied, interview, rejected, offer, with a follow-up date.

## Tech

| Part | Tool |
|---|---|
| Website + server | Next.js 16 (App Router, Server Actions, TypeScript), Tailwind CSS |
| Login, database, CV storage | Supabase (email + password auth, Postgres with Row Level Security, Storage) |
| AI | Google Gemini API, behind a small provider interface so another model can be swapped in |
| Tests | Vitest, PGlite (runs the real database schema in memory) |
| Hosting | Vercel |

## Project structure

```
web/
  app/                 pages, Server Actions (actions.ts) and UI components
  lib/ai/              AI provider interface, Gemini client, prompts and answer validation
  lib/safe-fetch.ts    reads job links safely (blocks private/internal addresses)
  lib/pdf.ts           CV text extraction
  tests/               database security tests
database/schema.sql    tables, security rules, daily AI limit, CV storage bucket
```

## Run locally

Requires Node.js 20 or newer.

```bash
cd web
npm install
cp ../.env.example .env.local   # then fill in the values
npm run dev                     # http://localhost:3000
npm test                        # run all tests
```

Run `database/schema.sql` once in the Supabase SQL editor before first use.
