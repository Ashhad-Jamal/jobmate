# JobMate

AI-powered job search for Pakistan. JobMate collects jobs from many platforms into one search, shows how well your CV matches each job, and helps you apply with a tailored application.

> Work in progress. A full README with screenshots and architecture is coming.

## Project structure

```
web/        Next.js website (App Router, TypeScript, Tailwind CSS)
scraper/    Python job scrapers, one module per source
database/   Supabase SQL schema
.github/    GitHub Actions (daily scraper)
```

## Run the website locally

Requires Node.js 20 or newer.

```bash
cd web
npm install
npm run dev
```

Then open http://localhost:3000.

Environment variables are listed in [.env.example](.env.example). Put real values in `web/.env.local`, which is never committed.
