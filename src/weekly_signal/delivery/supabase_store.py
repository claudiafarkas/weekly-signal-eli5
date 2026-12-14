"""Read the hosted signup list and the used-story record from Supabase.

Both tables are defined in supabase/schema.sql. Only the service-role key can
read them. When SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing, the
scripts fall back to the files on this machine.
"""

import os
from dataclasses import dataclass

import httpx

_PAGE = 1000


@dataclass(frozen=True)
class Supabase:
    url: str
    key: str

    def headers(self, **extra: str) -> dict[str, str]:
        return {"apikey": self.key, "Authorization": f"Bearer {self.key}", **extra}


@dataclass(frozen=True)
class Subscriber:
    email: str
    unsubscribe_token: str


def supabase_from_env() -> Supabase | None:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        return None
    return Supabase(url=url, key=key)


def load_subscribers(db: Supabase, *, get: object | None = None) -> list[Subscriber]:
    """Every address that has not unsubscribed, oldest first."""
    rows = _select_all(
        db,
        "subscribers?select=email,unsubscribe_token&unsubscribed_at=is.null&order=created_at",
        get=get,
    )
    return [Subscriber(email=row["email"], unsubscribe_token=row["unsubscribe_token"]) for row in rows]


def load_hosted_seen_ids(db: Supabase, *, get: object | None = None) -> set[str]:
    rows = _select_all(db, "seen_articles?select=article_id&order=article_id", get=get)
    return {row["article_id"] for row in rows}


def remember_hosted_seen_ids(db: Supabase, article_ids: list[str], *, post: object | None = None) -> None:
    """Record ids so a later run skips them. Ids already stored are ignored."""
    if not article_ids:
        return
    request = post or httpx.post
    response = request(
        f"{db.url}/rest/v1/seen_articles",
        headers=db.headers(
            Prefer="resolution=ignore-duplicates,return=minimal",
            **{"Content-Type": "application/json"},
        ),
        json=[{"article_id": article_id} for article_id in article_ids],
        timeout=30,
    )
    _raise_for_status(response)


def _select_all(db: Supabase, query: str, *, get: object | None) -> list[dict]:
    request = get or httpx.get
    rows: list[dict] = []
    while True:
        response = request(
            f"{db.url}/rest/v1/{query}&limit={_PAGE}&offset={len(rows)}",
            headers=db.headers(),
            timeout=30,
        )
        _raise_for_status(response)
        page = response.json()
        rows.extend(page)
        if len(page) < _PAGE:
            return rows


def _raise_for_status(response: object) -> None:
    status = getattr(response, "status_code", 200)
    if status < 400:
        return
    message = ""
    try:
        body = response.json()  # type: ignore[attr-defined]
        if isinstance(body, dict):
            message = str(body.get("message") or "")
    except ValueError:
        pass
    detail = f": {message}" if message else ""
    raise RuntimeError(f"Supabase refused the request ({status}){detail}")
