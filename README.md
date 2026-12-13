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

## Run the scraper locally

Requires Python 3.10 or newer.

```bash
cd scraper
python -m venv .venv
.venv\Scripts\activate          # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python -m unittest -v           # run the tests
python main.py --dry-run        # fetch and clean jobs, save nothing
python main.py                  # fetch, clean and save to Supabase (needs scraper/.env)
```

`scraper/.env` needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

## Job sources

| Source | What we take | Terms we follow |
|---|---|---|
| [Himalayas](https://himalayas.app/api) | Remote jobs open to candidates in Pakistan | Apply links unchanged, source credited and linked, expired jobs deleted |
| [Jobicy](https://jobicy.com) | Remote jobs open to Asia-Pacific or worldwide | Source credited and linked, Apply goes to the original job URL |
