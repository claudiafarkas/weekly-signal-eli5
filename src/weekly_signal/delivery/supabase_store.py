"""Read and write the hosted tables defined in supabase/schema.sql.

Only the service-role key can read or write them. When SUPABASE_URL or
SUPABASE_SERVICE_ROLE_KEY is missing, the scripts fall back to the files on
this machine. The Sunday job writes articles, runs, and editions, and still
uses the subscriber and seen-id helpers.
"""

import os
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlparse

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


class SupabaseUnreachable(RuntimeError):
    """The hosted project did not answer. A paused Free project can make the host NXDOMAIN."""


def supabase_from_env() -> Supabase | None:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        return None
    return Supabase(url=url, key=key)


def hosted_hostname(db: Supabase) -> str:
    return urlparse(db.url).hostname or db.url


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
    response = _hosted_call(
        db,
        lambda: request(
            f"{db.url}/rest/v1/seen_articles",
            headers=db.headers(
                Prefer="resolution=ignore-duplicates,return=minimal",
                **{"Content-Type": "application/json"},
            ),
            json=[{"article_id": article_id} for article_id in article_ids],
            timeout=30,
        ),
    )
    _raise_for_status(response)


def save_articles(db: Supabase, articles: list[dict], *, post: object | None = None) -> None:
    """Insert or update stories by article_id. Empty scores stay empty."""
    if not articles:
        return
    now = _now()
    rows = []
    for article in articles:
        row = dict(article)
        row.setdefault("updated_at", now)
        rows.append(row)
    _post(
        db,
        "articles",
        rows,
        post=post,
        prefer="resolution=merge-duplicates,return=minimal",
    )


def load_article(db: Supabase, article_id: str, *, get: object | None = None) -> dict | None:
    rows = _select_all(
        db,
        f"articles?article_id=eq.{article_id}&select=*",
        get=get,
    )
    return rows[0] if rows else None


def start_pipeline_run(db: Supabase, trigger: str, *, post: object | None = None) -> dict:
    """Open a run row. Counts and mail_sent can be filled when the run ends."""
    rows = _post(
        db,
        "pipeline_runs",
        {"trigger": trigger, "status": "running", "mail_sent": False},
        post=post,
        prefer="return=representation",
    )
    return rows[0]


def finish_pipeline_run(
    db: Supabase,
    run_id: str,
    *,
    status: str,
    mail_sent: bool,
    error_text: str | None = None,
    counts: dict | None = None,
    patch: object | None = None,
) -> dict:
    """Close a run row with success or failure."""
    body: dict = {
        "status": status,
        "mail_sent": mail_sent,
        "finished_at": _now(),
        "error_text": error_text,
    }
    if counts:
        body.update(counts)
    rows = _patch(
        db,
        f"pipeline_runs?id=eq.{run_id}",
        body,
        patch=patch,
    )
    return rows[0]


def load_pipeline_run(db: Supabase, run_id: str, *, get: object | None = None) -> dict | None:
    rows = _select_all(db, f"pipeline_runs?id=eq.{run_id}&select=*", get=get)
    return rows[0] if rows else None


def save_newsletter_edition(
    db: Supabase,
    *,
    html: str,
    article_ids: list[str],
    pipeline_run_id: str | None = None,
    sent_at: str | None = None,
    post: object | None = None,
) -> dict:
    """Store the HTML of one issue and the article ids it carried."""
    row: dict = {"html": html, "article_ids": article_ids}
    if pipeline_run_id:
        row["pipeline_run_id"] = pipeline_run_id
    if sent_at:
        row["sent_at"] = sent_at
    rows = _post(
        db,
        "newsletter_editions",
        row,
        post=post,
        prefer="return=representation",
    )
    return rows[0]


def mark_newsletter_edition_sent(
    db: Supabase,
    edition_id: str,
    *,
    sent_at: str | None = None,
    patch: object | None = None,
) -> dict:
    """Stamp sent_at after mail actually goes out."""
    rows = _patch(
        db,
        f"newsletter_editions?id=eq.{edition_id}",
        {"sent_at": sent_at or _now()},
        patch=patch,
    )
    return rows[0]


def load_latest_newsletter_edition(db: Supabase, *, get: object | None = None) -> dict | None:
    rows = _select_all(
        db,
        "newsletter_editions?select=id,pipeline_run_id,html,article_ids,sent_at,created_at&order=created_at.desc",
        get=get,
    )
    return rows[0] if rows else None


def load_newsletter_edition(
    db: Supabase, edition_id: str, *, get: object | None = None
) -> dict | None:
    rows = _select_all(
        db,
        f"newsletter_editions?id=eq.{edition_id}&select=*",
        get=get,
    )
    return rows[0] if rows else None


def _select_all(db: Supabase, query: str, *, get: object | None) -> list[dict]:
    request = get or httpx.get
    rows: list[dict] = []
    while True:
        joiner = "&" if "?" in query else "?"
        response = _hosted_call(
            db,
            lambda: request(
                f"{db.url}/rest/v1/{query}{joiner}limit={_PAGE}&offset={len(rows)}",
                headers=db.headers(),
                timeout=30,
            ),
        )
        _raise_for_status(response)
        page = response.json()
        rows.extend(page)
        if len(page) < _PAGE:
            return rows


def _post(
    db: Supabase,
    table: str,
    payload: dict | list,
    *,
    post: object | None,
    prefer: str,
) -> list[dict]:
    request = post or httpx.post
    response = _hosted_call(
        db,
        lambda: request(
            f"{db.url}/rest/v1/{table}",
            headers=db.headers(
                Prefer=prefer,
                **{"Content-Type": "application/json"},
            ),
            json=payload,
            timeout=30,
        ),
    )
    _raise_for_status(response)
    if "return=representation" not in prefer:
        return []
    body = response.json()
    return body if isinstance(body, list) else [body]


def _patch(db: Supabase, query: str, payload: dict, *, patch: object | None) -> list[dict]:
    request = patch or httpx.patch
    response = _hosted_call(
        db,
        lambda: request(
            f"{db.url}/rest/v1/{query}",
            headers=db.headers(
                Prefer="return=representation",
                **{"Content-Type": "application/json"},
            ),
            json=payload,
            timeout=30,
        ),
    )
    _raise_for_status(response)
    body = response.json()
    return body if isinstance(body, list) else [body]


def _hosted_call(db: Supabase, action):
    try:
        return action()
    except (httpx.ConnectError, httpx.ConnectTimeout, OSError) as error:
        host = hosted_hostname(db)
        raise SupabaseUnreachable(
            f"Supabase host does not resolve or is unreachable ({host}). "
            "A paused Free-plan project can make the host NXDOMAIN. "
            "Open the weeklysignal dashboard to wake it, then rerun. "
            f"{error}"
        ) from error


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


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
