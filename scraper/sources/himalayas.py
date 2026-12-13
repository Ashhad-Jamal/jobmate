"""Himalayas: remote jobs open to candidates in Pakistan.

API docs and terms: https://himalayas.app/api
Terms we follow: the Apply button uses `applicationLink` unchanged, we show
Himalayas as the source with a link, and we delete jobs after they expire.
"""

import time
from datetime import datetime, timezone

import requests

NAME = "himalayas"
SEARCH_URL = "https://himalayas.app/jobs/api/search"
MAX_PAGES = 150  # 20 jobs per page; about 2,400 jobs were open to Pakistan in Dec 2026
DELAY_SECONDS = 1  # be polite: one request per second


def fetch(session: requests.Session) -> list[dict]:
    jobs = []
    for page in range(1, MAX_PAGES + 1):
        resp = session.get(SEARCH_URL, params={"country": "Pakistan", "page": page}, timeout=30)
        if resp.status_code == 429:
            print(f"  [{NAME}] rate limited on page {page}, keeping what we have")
            break
        resp.raise_for_status()
        batch = resp.json().get("jobs") or []
        if not batch:
            break
        jobs.extend(_to_job(raw) for raw in batch)
        time.sleep(DELAY_SECONDS)
    return jobs


def _to_job(raw: dict) -> dict:
    return {
        "title": raw.get("title"),
        "company": raw.get("companyName"),
        "city": "Remote",
        "description": raw.get("description") or raw.get("excerpt"),
        "apply_url": raw.get("applicationLink"),
        "source": NAME,
        "source_url": raw.get("guid"),
        "posted_at": _from_unix(raw.get("pubDate")),
        "expires_at": _from_unix(raw.get("expiryDate")),
    }


def _from_unix(value) -> str | None:
    try:
        return datetime.fromtimestamp(int(value), tz=timezone.utc).isoformat()
    except (TypeError, ValueError):
        return None
