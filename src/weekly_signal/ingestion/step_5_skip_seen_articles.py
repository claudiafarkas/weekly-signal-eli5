"""Drop stories that an earlier run already used.

step_4_rank_candidates.py builds this week's shortlist. The same story can
appear again next week because each feed covers about 8 days. This step
removes an article when its article_id is already in the local record. It
does not download, and it does not call a model.

Remembering happens after the letter is sent. Stories that were only scored
and then left out stay eligible.
"""

import sqlite3
from pathlib import Path

from weekly_signal.models import Article


def skip_seen_articles(articles: list[Article], seen_ids: set[str]) -> list[Article]:
    """Keep the original order, minus stories whose ids are already recorded."""
    return [article for article in articles if article.article_id not in seen_ids]


def load_seen_ids(path: Path) -> set[str]:
    """Return every article_id stored at path. A missing file means none yet."""
    if not path.exists():
        return set()
    connection = _connect(path)
    try:
        rows = connection.execute("SELECT article_id FROM seen_articles").fetchall()
    finally:
        connection.close()
    return {row[0] for row in rows}


def remember_seen_articles(path: Path, articles: list[Article]) -> None:
    """Record article ids so a later run can skip them. Repeats are ignored."""
    remember_seen_ids(path, [article.article_id for article in articles])


def remember_seen_ids(path: Path, article_ids: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = _connect(path)
    try:
        connection.executemany(
            "INSERT OR IGNORE INTO seen_articles (article_id) VALUES (?)",
            [(article_id,) for article_id in article_ids],
        )
        connection.commit()
    finally:
        connection.close()


def _connect(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path)
    connection.execute(
        "CREATE TABLE IF NOT EXISTS seen_articles (article_id TEXT PRIMARY KEY)"
    )
    return connection
