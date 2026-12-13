"""Daily job scraper: fetch from every source, clean, de-duplicate, save to Supabase.

Usage (from the scraper/ folder):
    python main.py             # scrape and save
    python main.py --dry-run   # scrape and print a summary, save nothing (no keys needed)
"""

import argparse
import sys
from collections import Counter

import requests
from dotenv import load_dotenv

from clean import clean_jobs
from sources import SOURCES

USER_AGENT = "JobMateBot/0.1 (+https://github.com/Ashhad-Jamal/jobmate)"


def main() -> int:
    parser = argparse.ArgumentParser(description="Scrape jobs into Supabase")
    parser.add_argument("--dry-run", action="store_true", help="don't write to the database")
    args = parser.parse_args()

    load_dotenv()  # reads scraper/.env on your laptop; GitHub Actions passes real env vars
    session = requests.Session()
    session.headers["User-Agent"] = USER_AGENT

    raw_jobs = []
    failed = []
    for source in SOURCES:
        # One broken source must not stop the others.
        try:
            jobs = source.fetch(session)
            print(f"{source.NAME}: fetched {len(jobs)} jobs")
            raw_jobs.extend(jobs)
        except Exception as exc:
            print(f"{source.NAME}: FAILED ({exc})")
            failed.append(source.NAME)

    jobs = clean_jobs(raw_jobs)
    print(f"After cleaning and de-duplication: {len(jobs)} jobs "
          f"({len(raw_jobs) - len(jobs)} removed)")
    print("  by source:", dict(Counter(job["source"] for job in jobs)))
    print("  with apply email:", sum(1 for job in jobs if job["apply_email"]))

    if args.dry_run:
        for job in jobs[:5]:
            print(f"  - {job['title']} | {job['company']} | {job['city']} | {job['source_url']}")
        print("Dry run: nothing saved.")
    else:
        from db import Supabase

        db = Supabase(session)
        db.upsert_jobs(jobs)
        print(f"Saved {len(jobs)} jobs to Supabase")
        print(f"Deleted {db.delete_expired_jobs()} expired jobs")

    # Exit with an error if every source failed, so GitHub Actions marks the run red.
    return 1 if failed and len(failed) == len(SOURCES) else 0


if __name__ == "__main__":
    sys.exit(main())
