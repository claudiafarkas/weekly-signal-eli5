from pathlib import Path

import pytest

SCHEMA = Path(__file__).resolve().parents[1] / "supabase" / "schema.sql"
MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20261229_phase4_lineage.sql"
)


class LineageStore:
    """In-memory stand-in for the both-ends rule the live tables enforce."""

    def __init__(self) -> None:
        self.sources: set[tuple[str, str]] = set()
        self.edges: list[tuple[tuple[str, str], tuple[str, str], str]] = []

    def remember(self, kind: str, source_key: str) -> None:
        self.sources.add((kind, source_key))

    def record(
        self,
        from_end: tuple[str, str] | None,
        to_end: tuple[str, str] | None,
        relation: str,
    ) -> None:
        if from_end is None or to_end is None:
            raise ValueError("A relationship needs both ends.")
        if from_end not in self.sources or to_end not in self.sources:
            raise ValueError("A relationship needs both ends.")
        self.edges.append((from_end, to_end, relation))


def test_relationship_is_refused_when_either_end_is_missing() -> None:
    store = LineageStore()
    article = ("article", "163427c9e4bf40a3")
    edition = ("newsletter_edition", "290f1676-c3c6-4544-92d7-68d424dab290")
    store.remember(*article)

    with pytest.raises(ValueError, match="both ends"):
        store.record(article, None, "included")
    with pytest.raises(ValueError, match="both ends"):
        store.record(None, edition, "included")
    with pytest.raises(ValueError, match="both ends"):
        store.record(article, edition, "included")

    store.remember(*edition)
    store.record(article, edition, "included")
    assert store.edges == [(article, edition, "included")]


def test_missing_article_does_not_create_a_filler_edge() -> None:
    store = LineageStore()
    edition = ("newsletter_edition", "290f1676-c3c6-4544-92d7-68d424dab290")
    store.remember(*edition)

    with pytest.raises(ValueError, match="both ends"):
        store.record(("article", "aaaaaaaaaaaaaaaa"), edition, "included")
    assert store.edges == []


def test_schema_stores_lineage_only_when_both_ends_exist() -> None:
    sql = SCHEMA.read_text(encoding="utf-8")

    assert "create table if not exists public.content_items" in sql
    assert "create table if not exists public.content_relationships" in sql
    assert "kind in ('article', 'pipeline_run', 'newsletter_edition')" in sql
    assert "relation in ('produced', 'included')" in sql
    assert "relationship requires both ends to exist" in sql
    assert "content item source does not exist" in sql
    assert "alter table public.content_items enable row level security;" in sql
    assert "alter table public.content_relationships enable row level security;" in sql
    assert "grant select, insert, update on public.content_items to service_role;" in sql
    assert "grant select, insert, update on public.content_relationships to service_role;" in sql
    assert "brief" not in sql
    assert "tiktok" not in sql.lower()
    assert "drop table" not in sql.lower()


def test_phase4_migration_is_additive() -> None:
    sql = MIGRATION.read_text(encoding="utf-8")

    assert "create table if not exists public.content_items" in sql
    assert "create table if not exists public.content_relationships" in sql
    assert "record_edition_lineage" in sql
    assert "drop table" not in sql.lower()
    assert "alter table public.subscribers" not in sql
    assert "alter table public.seen_articles" not in sql
    assert "alter table public.articles" not in sql
    assert "create table if not exists public.subscribers" not in sql
    assert "create table if not exists public.articles" not in sql
