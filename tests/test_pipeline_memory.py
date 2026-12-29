from datetime import datetime, timezone
from pathlib import Path

import pytest

from weekly_signal.delivery.pipeline_memory import (
    article_row,
    discovered_rows,
    load_run_state,
    refuse_sandbox_subscriber_send,
    run_counts,
    scored_rows,
    trigger_from_env,
    write_run_state,
)
from weekly_signal.editorial.step_6_select_stories import ScoreRow, Selection
from weekly_signal.models import Article


def _article(article_id: str = "aaaaaaaaaaaaaaaa") -> Article:
    return Article(
        article_id=article_id,
        source_id="the-verge",
        publisher="The Verge",
        title="A story",
        url="https://example.com/story",
        published_at=datetime(2026, 12, 28, tzinfo=timezone.utc),
        description="A summary",
        content_excerpt="Body",
    )


def test_trigger_is_local_without_github(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GITHUB_EVENT_NAME", raising=False)
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    assert trigger_from_env() == "local"


def test_trigger_follows_the_github_event(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GITHUB_EVENT_NAME", "schedule")
    assert trigger_from_env() == "schedule"
    monkeypatch.setenv("GITHUB_EVENT_NAME", "workflow_dispatch")
    assert trigger_from_env() == "manual"


def test_discovered_rows_keep_the_first_copy() -> None:
    first = _article()
    copy = _article()
    rows = discovered_rows([first, copy])
    assert len(rows) == 1
    assert rows[0]["article_id"] == "aaaaaaaaaaaaaaaa"
    assert "importance" not in rows[0]


def test_scored_rows_carry_the_model_fields() -> None:
    article = _article()
    selection = Selection(
        rows=[
            ScoreRow(
                article=article,
                importance=4,
                relevance=5,
                learning=3,
                verdict="keep",
                reason="kept because importance is 4",
                big_picture="Picture",
                eli5="Plain",
                what_it_means="Meaning",
            )
        ],
        chosen=[article],
        limit=5,
    )
    row = scored_rows(selection)[0]
    assert row["importance"] == 4
    assert row["verdict"] == "keep"
    assert row["eli5"] == "Plain"


def test_article_row_leaves_scores_empty_until_asked() -> None:
    row = article_row(_article())
    assert row["published_at"] == "2026-12-28T00:00:00+00:00"
    assert "verdict" not in row


def test_run_state_round_trip(tmp_path: Path) -> None:
    write_run_state(tmp_path, {"run_id": "run-1", "counts": run_counts(downloaded=2, kept=2, candidates=2, skipped_seen=0)})
    assert load_run_state(tmp_path)["run_id"] == "run-1"


def test_sandbox_from_address_blocks_a_subscriber_send() -> None:
    with pytest.raises(RuntimeError, match="sandbox"):
        refuse_sandbox_subscriber_send(
            "The Cloud's Gazette <onboarding@resend.dev>",
            test_send=False,
        )


def test_sandbox_from_address_still_allows_a_test_send() -> None:
    refuse_sandbox_subscriber_send(
        "The Cloud's Gazette <onboarding@resend.dev>",
        test_send=True,
    )
