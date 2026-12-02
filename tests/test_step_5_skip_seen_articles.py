from pathlib import Path

from weekly_signal.ingestion.step_5_skip_seen_articles import (
    load_seen_ids,
    remember_seen_articles,
    skip_seen_articles,
)
from weekly_signal.models import Article


def _article(article_id: str) -> Article:
    return Article(
        article_id=article_id,
        source_id="example",
        publisher="Example Times",
        title=article_id,
        url=f"https://example.com/{article_id}",
    )


def test_skips_a_recorded_id_and_keeps_order() -> None:
    first = _article("first")
    seen = _article("seen")
    third = _article("third")

    remaining = skip_seen_articles([first, seen, third], {"seen"})

    assert remaining == [first, third]


def test_missing_record_means_nothing_has_been_seen(tmp_path: Path) -> None:
    assert load_seen_ids(tmp_path / "seen.sqlite") == set()


def test_remembered_ids_are_skipped_on_the_next_read(tmp_path: Path) -> None:
    path = tmp_path / "seen.sqlite"
    sent = _article("sent")
    fresh = _article("fresh")
    remember_seen_articles(path, [sent])

    remaining = skip_seen_articles([sent, fresh], load_seen_ids(path))

    assert remaining == [fresh]


def test_remembering_the_same_id_twice_keeps_one_row(tmp_path: Path) -> None:
    path = tmp_path / "seen.sqlite"
    story = _article("sent")

    remember_seen_articles(path, [story])
    remember_seen_articles(path, [story])

    assert load_seen_ids(path) == {"sent"}
