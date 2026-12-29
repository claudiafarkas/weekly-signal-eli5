"""Turn pipeline results into hosted rows, and keep the open run on disk.

The write script opens a run and leaves data/run.json. The send script reads
that file, then closes the run. A GAZETTE_TO test send still records no seen
ids. The run and edition rows are the notebook of what the attempt did.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from weekly_signal.editorial.step_6_select_stories import ScoreRow, Selection
from weekly_signal.models import Article

SANDBOX_FROM = "onboarding@resend.dev"


def trigger_from_env() -> str:
    """schedule, manual, or local. GitHub sets GITHUB_EVENT_NAME on Actions."""
    event = os.environ.get("GITHUB_EVENT_NAME", "").strip()
    if event == "schedule":
        return "schedule"
    if event in {"workflow_dispatch", "workflow_call"}:
        return "manual"
    if os.environ.get("GITHUB_ACTIONS", "").strip() == "true":
        return "manual"
    return "local"


def article_row(article: Article, score: ScoreRow | None = None) -> dict:
    """One articles-table row. Scores stay empty until a later upsert fills them."""
    row: dict = {
        "article_id": article.article_id,
        "source_id": article.source_id,
        "publisher": article.publisher,
        "title": article.title,
        "url": article.url,
        "published_at": article.published_at.isoformat() if article.published_at else None,
        "description": article.description,
        "content_excerpt": article.content_excerpt,
    }
    if score is None:
        return row
    row.update(
        {
            "importance": score.importance,
            "relevance": score.relevance,
            "learning": score.learning,
            "verdict": score.verdict,
            "reason": score.reason,
            "big_picture": score.big_picture or None,
            "eli5": score.eli5 or None,
            "what_it_means": score.what_it_means or None,
        }
    )
    return row


def unique_articles(articles: list[Article]) -> list[Article]:
    """Keep the first copy of each article_id."""
    found: list[Article] = []
    seen: set[str] = set()
    for article in articles:
        if article.article_id in seen:
            continue
        seen.add(article.article_id)
        found.append(article)
    return found


def discovered_rows(articles: list[Article]) -> list[dict]:
    return [article_row(article) for article in unique_articles(articles)]


def scored_rows(selection: Selection) -> list[dict]:
    return [article_row(row.article, row) for row in selection.rows]


def run_counts(
    *,
    downloaded: int,
    kept: int,
    candidates: int,
    skipped_seen: int,
    scored: int = 0,
    chosen: int = 0,
    sent: int | None = None,
) -> dict:
    counts = {
        "downloaded_count": downloaded,
        "kept_count": kept,
        "candidate_count": candidates,
        "skipped_seen_count": skipped_seen,
        "scored_count": scored,
        "chosen_count": chosen,
    }
    if sent is not None:
        counts["sent_count"] = sent
    return counts


def run_state_path(root: Path) -> Path:
    return root / "data" / "run.json"


def write_run_state(root: Path, state: dict) -> None:
    path = run_state_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state), encoding="utf-8")


def load_run_state(root: Path) -> dict | None:
    path = run_state_path(root)
    if not path.exists():
        return None
    raw = json.loads(path.read_text(encoding="utf-8"))
    return raw if isinstance(raw, dict) else None


def clear_run_state(root: Path) -> None:
    run_state_path(root).unlink(missing_ok=True)


def refuse_sandbox_subscriber_send(sender: str, *, test_send: bool) -> None:
    """Sandbox mail can reach only the Resend account inbox. Subscriber sends need a verified domain."""
    if test_send:
        return
    if SANDBOX_FROM in sender.lower():
        raise RuntimeError(
            "RESEND_FROM is still the Resend sandbox address. "
            "Sandbox mail can go only to the Resend account inbox. "
            "Verify a domain in Resend and set RESEND_FROM to an address on that domain."
        )
