"""Turn raw job dicts from the sources into clean rows for the jobs table."""

import re

from bs4 import BeautifulSoup

MAX_DESCRIPTION_CHARS = 20_000

CITY_ALIASES = {
    "khi": "Karachi",
    "karachi": "Karachi",
    "lhr": "Lahore",
    "lahore": "Lahore",
    "isb": "Islamabad",
    "islamabad": "Islamabad",
    "rwp": "Rawalpindi",
    "pindi": "Rawalpindi",
    "rawalpindi": "Rawalpindi",
    "fsd": "Faisalabad",
    "faisalabad": "Faisalabad",
    "lyallpur": "Faisalabad",
    "mul": "Multan",
    "multan": "Multan",
    "psh": "Peshawar",
    "peshawar": "Peshawar",
    "quetta": "Quetta",
    "hyd": "Hyderabad",
    "hyderabad": "Hyderabad",
    "sialkot": "Sialkot",
    "gujranwala": "Gujranwala",
    "remote": "Remote",
    "work from home": "Remote",
    "wfh": "Remote",
    "anywhere": "Remote",
}

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
IGNORED_EMAIL_PARTS = ("noreply", "no-reply", "example.com", "sentry", ".png", ".jpg")


def clean_jobs(raw_jobs: list[dict]) -> list[dict]:
    cleaned = [job for job in (clean_job(raw) for raw in raw_jobs) if job]
    return dedupe(cleaned)


def clean_job(raw: dict) -> dict | None:
    title = _squash(raw.get("title"))
    source_url = (raw.get("source_url") or "").strip()
    if not title or not source_url:
        return None

    description = html_to_text(raw.get("description"))
    return {
        "title": title,
        "company": _squash(raw.get("company")) or None,
        "city": normalize_city(raw.get("city")),
        "description": description or None,
        "apply_email": raw.get("apply_email") or extract_email(description),
        "apply_url": (raw.get("apply_url") or "").strip() or None,
        "source": raw["source"],
        "source_url": source_url,
        "posted_at": raw.get("posted_at"),
        "expires_at": raw.get("expires_at"),
    }


def html_to_text(html: str | None) -> str:
    if not html:
        return ""
    text = BeautifulSoup(html, "html.parser").get_text("\n")
    lines = [line.strip() for line in text.splitlines()]
    text = "\n".join(line for line in lines if line)
    return text[:MAX_DESCRIPTION_CHARS]


def normalize_city(city: str | None) -> str | None:
    """'Khi' -> 'Karachi', 'Lahore, Pakistan' -> 'Lahore'. Unknown cities are title-cased."""
    if not city:
        return None
    key = re.sub(r",?\s*pakistan$", "", city.strip().lower()).strip(" ,.")
    if not key:
        return None
    return CITY_ALIASES.get(key, key.title())


def extract_email(text: str | None) -> str | None:
    """Find a 'send your CV to ...' address in the job text."""
    for match in EMAIL_RE.findall(text or ""):
        email = match.strip(".").lower()
        if not any(part in email for part in IGNORED_EMAIL_PARTS):
            return email
    return None


def dedupe(jobs: list[dict]) -> list[dict]:
    """Drop repeats: first exact source_url, then the same title words at the same company.

    Only filler words are ignored, so 'Urdu Specialist' and 'Dari Specialist', or
    'Engineer - C#' and 'Engineer - Python', stay separate jobs.
    """
    kept = []
    seen_urls = set()
    seen_titles = set()

    for job in jobs:
        if job["source_url"] in seen_urls:
            continue
        company = " ".join(sorted(_title_words(job["company"])))
        title_key = (company, _title_words(job["title"]))
        if company and title_key in seen_titles:
            continue
        seen_urls.add(job["source_url"])
        seen_titles.add(title_key)
        kept.append(job)
    return kept


# Words that don't change which job it is: "Sales Rep - Remote" == "Sales Rep".
FILLER_WORDS = {
    "remote", "global", "worldwide", "anywhere", "hybrid", "onsite", "wfh",
    "contract", "contractor", "freelance", "full", "part", "time", "fulltime", "parttime",
    "urgent", "hiring", "job", "position", "role", "pakistan", "the", "and", "for", "of",
    *CITY_ALIASES,
}
WORD_ALIASES = {"sr": "senior", "jr": "junior", "mgr": "manager", "dev": "developer"}


def _title_words(text: str | None) -> frozenset[str]:
    """'Sr. C++ Developer (Remote, KHI)' -> {'senior', 'cpp', 'developer'}"""
    text = (text or "").lower()
    text = text.replace("c++", " cpp ").replace("c#", " csharp ").replace(".net", " dotnet ")
    text = text.replace("'", "").replace("’", "")  # "DevOp's" -> "devops"
    words = re.sub(r"[^a-z0-9]+", " ", text).split()
    words = (WORD_ALIASES.get(word, word) for word in words)
    return frozenset(word for word in words if word not in FILLER_WORDS)


def _squash(text: str | None) -> str:
    return " ".join((text or "").split())
