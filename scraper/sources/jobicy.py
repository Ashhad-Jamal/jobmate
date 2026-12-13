"""Jobicy: remote jobs open to Asia-Pacific (which includes Pakistan) or worldwide.

API: https://jobicy.com/api/jobs
Terms we follow: credit Jobicy with a link, and every Apply button goes to the
original job URL from the feed.
"""

import requests

NAME = "jobicy"
API_URL = "https://jobicy.com/api/jobs"

# geo=apac also returns jobs limited to one country (e.g. "Philippines").
# Keep only the ones a candidate in Pakistan can actually apply to.
OPEN_TO_PAKISTAN = ("anywhere", "worldwide", "apac", "asia", "pakistan")


def fetch(session: requests.Session) -> list[dict]:
    resp = session.get(API_URL, params={"count": 100, "geo": "apac"}, timeout=30)
    resp.raise_for_status()
    raw_jobs = resp.json().get("jobs") or []
    return [_to_job(raw) for raw in raw_jobs if _open_to_pakistan(raw.get("jobGeo"))]


def _open_to_pakistan(geo: str | None) -> bool:
    geo = (geo or "").lower()
    return any(word in geo for word in OPEN_TO_PAKISTAN)


def _to_job(raw: dict) -> dict:
    return {
        "title": raw.get("jobTitle"),
        "company": raw.get("companyName"),
        "city": "Remote",
        "description": raw.get("jobDescription") or raw.get("jobExcerpt"),
        "apply_url": raw.get("url"),
        "source": NAME,
        "source_url": raw.get("url"),
        "posted_at": raw.get("pubDate"),
        "expires_at": raw.get("expiryDate"),
    }
