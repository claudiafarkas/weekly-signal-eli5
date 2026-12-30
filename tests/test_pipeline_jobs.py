from datetime import datetime, timezone
from pathlib import Path

import pytest

from weekly_signal.delivery.supabase_store import Supabase
from weekly_signal.editorial.step_6_select_stories import ScoreRow, Selection
from weekly_signal.models import Article, Source
from weekly_signal.pipeline_jobs import send_gazette_job, write_letter_job

DB = Supabase(url="https://example.supabase.co", key="sb_secret_test")
RUN_ID = "11111111-1111-1111-1111-111111111111"
EDITION_ID = "22222222-2222-2222-2222-222222222222"


def _article() -> Article:
    return Article(
        article_id="aaaaaaaaaaaaaaaa",
        source_id="example",
        publisher="Example Times",
        title="A story",
        url="https://example.com/story",
        published_at=datetime.now(timezone.utc),
        description="Summary",
        content_excerpt="Body",
    )


def _source() -> Source:
    return Source(
        id="example",
        publisher="Example Times",
        kind="rss",
        url="https://example.com/feed.xml",
        enabled=True,
    )


def _selection(article: Article) -> Selection:
    row = ScoreRow(
        article=article,
        importance=4,
        relevance=4,
        learning=4,
        verdict="keep",
        reason="kept because importance is 4",
        big_picture="Picture",
        eli5="Plain",
        what_it_means="Meaning",
    )
    return Selection(rows=[row], chosen=[article], limit=5)


def _wire_write(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, letter: str | None) -> dict:
    article = _article()
    calls: dict[str, list] = {
        "articles": [],
        "editions": [],
        "finished": [],
        "started": [],
    }

    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.delenv("GITHUB_EVENT_NAME", raising=False)
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.supabase_from_env", lambda: DB)
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.load_source_addresses",
        lambda path: [_source()],
    )
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.download_source_content",
        lambda source: [article],
    )
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.load_hosted_seen_ids",
        lambda db: set(),
    )
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.select_stories",
        lambda fresh, complete, limit=5: _selection(article),
    )
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.render_letter",
        lambda selection: letter,
    )

    def start(db: Supabase, trigger: str) -> dict:
        calls["started"].append(trigger)
        return {"id": RUN_ID, "status": "running"}

    def save(db: Supabase, articles: list[dict]) -> None:
        calls["articles"].append(articles)

    def edition(db: Supabase, **kwargs: object) -> dict:
        calls["editions"].append(kwargs)
        return {"id": EDITION_ID}

    def finish(db: Supabase, run_id: str, **kwargs: object) -> dict:
        calls["finished"].append({"run_id": run_id, **kwargs})
        return {"id": run_id, **kwargs}

    monkeypatch.setattr("weekly_signal.pipeline_jobs.start_pipeline_run", start)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.save_articles", save)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.save_newsletter_edition", edition)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.finish_pipeline_run", finish)
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "sources.yaml").write_text("sources: []\n", encoding="utf-8")
    return calls


def test_a_written_letter_saves_articles_and_an_edition(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_write(monkeypatch, tmp_path, letter="<p>Gazette</p>")

    write_letter_job(tmp_path)

    assert calls["started"] == ["local"]
    assert calls["articles"][0][0]["article_id"] == "aaaaaaaaaaaaaaaa"
    assert calls["articles"][1][0]["verdict"] == "keep"
    assert calls["editions"][0]["html"] == "<p>Gazette</p>"
    assert calls["editions"][0]["pipeline_run_id"] == RUN_ID
    assert calls["finished"] == []
    assert (tmp_path / "data" / "letter.html").read_text(encoding="utf-8") == "<p>Gazette</p>"
    assert (tmp_path / "data" / "run.json").exists()


def test_no_letter_closes_the_run_without_an_edition(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_write(monkeypatch, tmp_path, letter=None)

    write_letter_job(tmp_path)

    assert calls["editions"] == []
    assert calls["finished"][0]["status"] == "succeeded"
    assert calls["finished"][0]["mail_sent"] is False


def test_a_failed_write_closes_the_run_as_failed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_write(monkeypatch, tmp_path, letter="<p>Gazette</p>")

    def boom(db: object) -> set[str]:
        raise RuntimeError("Supabase host does not resolve or is unreachable")

    monkeypatch.setattr("weekly_signal.pipeline_jobs.load_hosted_seen_ids", boom)

    with pytest.raises(RuntimeError, match="does not resolve"):
        write_letter_job(tmp_path)

    assert calls["finished"][0]["status"] == "failed"
    assert calls["finished"][0]["mail_sent"] is False
    assert "does not resolve" in str(calls["finished"][0]["error_text"])
    assert calls["editions"] == []


def _wire_send(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> dict:
    calls: dict[str, list] = {"remembered": [], "finished": [], "editions": [], "sent": []}
    data = tmp_path / "data"
    data.mkdir()
    (data / "letter.html").write_text("<p>Gazette</p>", encoding="utf-8")
    (data / "letter_ids.json").write_text('["aaaaaaaaaaaaaaaa"]', encoding="utf-8")
    (data / "run.json").write_text(
        '{"run_id": "%s", "edition_id": "%s", "counts": {"chosen_count": 1}}' % (RUN_ID, EDITION_ID),
        encoding="utf-8",
    )
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("RESEND_FROM", "The Weekly Signal <news@example.com>")
    monkeypatch.setenv("SITE_URL", "https://gazette.example")
    monkeypatch.delenv("GAZETTE_TO", raising=False)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.supabase_from_env", lambda: DB)
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.load_subscribers",
        lambda db: [type("S", (), {"email": "reader@example.com", "unsubscribe_token": "tok"})()],
    )

    def send(html: str, recipients: list[str], **kwargs: object) -> list[str]:
        calls["sent"].append(recipients)
        return recipients

    def remember(db: Supabase, article_ids: list[str]) -> None:
        calls["remembered"].append(article_ids)

    def mark(db: Supabase, edition_id: str) -> dict:
        calls["editions"].append(edition_id)
        return {"id": edition_id}

    def finish(db: Supabase, run_id: str, **kwargs: object) -> dict:
        calls["finished"].append({"run_id": run_id, **kwargs})
        return {"id": run_id}

    monkeypatch.setattr("weekly_signal.pipeline_jobs.send_letter", send)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.remember_hosted_seen_ids", remember)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.mark_newsletter_edition_sent", mark)
    monkeypatch.setattr("weekly_signal.pipeline_jobs.finish_pipeline_run", finish)
    return calls


def test_a_subscriber_send_records_seen_ids_and_closes_the_run(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_send(monkeypatch, tmp_path)

    send_gazette_job(tmp_path)

    assert calls["remembered"] == [["aaaaaaaaaaaaaaaa"]]
    assert calls["editions"] == [EDITION_ID]
    assert calls["finished"][0]["status"] == "succeeded"
    assert calls["finished"][0]["mail_sent"] is True
    assert calls["finished"][0]["counts"]["sent_count"] == 1


def test_a_gazette_to_send_records_no_seen_ids(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_send(monkeypatch, tmp_path)
    monkeypatch.setenv("GAZETTE_TO", "tester@example.com")
    monkeypatch.setenv("RESEND_FROM", "The Cloud's Gazette <onboarding@resend.dev>")

    send_gazette_job(tmp_path)

    assert calls["sent"] == [["tester@example.com"]]
    assert calls["remembered"] == []
    assert calls["finished"][0]["status"] == "succeeded"
    assert calls["finished"][0]["mail_sent"] is True


def test_a_failed_send_does_not_mark_stories_as_sent(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_send(monkeypatch, tmp_path)

    def refuse(*args: object, **kwargs: object) -> list[str]:
        raise RuntimeError("Resend refused the message (403)")

    monkeypatch.setattr("weekly_signal.pipeline_jobs.send_letter", refuse)

    with pytest.raises(RuntimeError, match="403"):
        send_gazette_job(tmp_path)

    assert calls["remembered"] == []
    assert calls["editions"] == []
    assert calls["finished"][0]["status"] == "failed"
    assert calls["finished"][0]["mail_sent"] is False


def test_send_loads_the_latest_stored_edition_when_no_letter_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_send(monkeypatch, tmp_path)
    (tmp_path / "data" / "letter.html").unlink()
    (tmp_path / "data" / "letter_ids.json").unlink()
    (tmp_path / "data" / "run.json").unlink()
    monkeypatch.setattr(
        "weekly_signal.pipeline_jobs.load_latest_newsletter_edition",
        lambda db: {
            "id": EDITION_ID,
            "pipeline_run_id": RUN_ID,
            "html": "<p>Stored gazette</p>",
            "article_ids": ["aaaaaaaaaaaaaaaa"],
        },
    )

    send_gazette_job(tmp_path)

    assert (tmp_path / "data" / "letter.html").read_text(encoding="utf-8") == "<p>Stored gazette</p>"
    assert calls["sent"] == [["reader@example.com"]]
    assert calls["editions"] == [EDITION_ID]


def test_a_sandbox_subscriber_send_fails_before_resend(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = _wire_send(monkeypatch, tmp_path)
    monkeypatch.setenv("RESEND_FROM", "The Cloud's Gazette <onboarding@resend.dev>")

    with pytest.raises(RuntimeError, match="sandbox"):
        send_gazette_job(tmp_path)

    assert calls["sent"] == []
    assert calls["remembered"] == []
    assert calls["finished"][0]["status"] == "failed"
