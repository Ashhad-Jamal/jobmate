"""Write jobs to Supabase through its REST API (PostgREST).

Uses the secret key, which bypasses Row Level Security, so this must only run
on a trusted machine: your laptop or GitHub Actions. Never in the browser.
"""

import os
from datetime import datetime, timezone

import requests

BATCH_SIZE = 500


class Supabase:
    def __init__(self, session: requests.Session):
        url = os.environ.get("SUPABASE_URL", "").strip()
        key = os.environ.get("SUPABASE_SECRET_KEY", "").strip()
        if not url or not key:
            raise SystemExit("Missing SUPABASE_URL or SUPABASE_SECRET_KEY (see .env.example)")
        # Accept both https://x.supabase.co and https://x.supabase.co/rest/v1/
        self.rest_url = url.rstrip("/").removesuffix("/rest/v1") + "/rest/v1"
        self.session = session
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    def upsert_jobs(self, jobs: list[dict]) -> None:
        """Insert new jobs; update existing ones (matched by source_url)."""
        for start in range(0, len(jobs), BATCH_SIZE):
            resp = self.session.post(
                f"{self.rest_url}/jobs",
                params={"on_conflict": "source_url"},
                json=jobs[start : start + BATCH_SIZE],
                headers={**self.headers, "Prefer": "resolution=merge-duplicates,return=minimal"},
                timeout=60,
            )
            _check(resp)

    def delete_expired_jobs(self) -> int:
        now = datetime.now(timezone.utc).isoformat()
        resp = self.session.delete(
            f"{self.rest_url}/jobs",
            params={"expires_at": f"lt.{now}", "select": "id"},
            headers={**self.headers, "Prefer": "return=representation"},
            timeout=60,
        )
        _check(resp)
        return len(resp.json())


def _check(resp: requests.Response) -> None:
    if not resp.ok:
        raise RuntimeError(f"Supabase error {resp.status_code}: {resp.text[:500]}")
