from pathlib import Path

import pytest

SCHEMA = Path(__file__).resolve().parents[1] / "supabase" / "schema.sql"
MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20261229_phase5_studio.sql"
)
APPROVED = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20261229_studio_approved.sql"
)
DELETE_GRANT = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20261230_studio_delete.sql"
)
UNCATEGORIZED = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20270101_studio_uncategorized.sql"
)


class StudioStore:
    """In-memory stand-in for the source-article rule the live table enforces."""

    def __init__(self) -> None:
        self.articles: set[str] = set()
        self.objects: list[tuple[str, str, str]] = []
        self.edges: list[tuple[str, str]] = []

    def remember_article(self, article_id: str) -> None:
        self.articles.add(article_id)

    def store(self, kind: str, article_id: str, title: str) -> None:
        if article_id not in self.articles:
            raise ValueError("A studio object needs a stored source article.")
        self.objects.append((kind, article_id, title))
        self.edges.append((article_id, title))


def test_studio_object_is_refused_without_a_source_article() -> None:
    store = StudioStore()
    with pytest.raises(ValueError, match="source article"):
        store.store("brief", "aaaaaaaaaaaaaaaa", "A sample brief")
    assert store.objects == []
    assert store.edges == []

    store.remember_article("163427c9e4bf40a3")
    store.store("brief", "163427c9e4bf40a3", "Chip export brief")
    assert store.objects == [("brief", "163427c9e4bf40a3", "Chip export brief")]


def test_schema_stores_studio_objects_only_from_real_articles() -> None:
    sql = SCHEMA.read_text(encoding="utf-8")

    assert "create table if not exists public.studio_objects" in sql
    assert "kind in ('brief', 'concept', 'draft')" in sql
    assert "status in ('draft', 'review', 'approved')" in sql
    assert "platform in ('tiktok', 'x', 'medium', 'pinterest', 'github', 'newsletter', 'uncategorized')" in sql
    assert "source_article_id text not null references public.articles (article_id)" in sql
    assert "alter table public.studio_objects enable row level security;" in sql
    assert "grant select, insert, update, delete on public.studio_objects to service_role;" in sql
    assert "record_studio_lineage" in sql
    assert "drop table" not in sql.lower()
    assert "auto-publish" not in sql.lower()


def test_phase5_migration_is_additive() -> None:
    sql = MIGRATION.read_text(encoding="utf-8")

    assert "create table if not exists public.studio_objects" in sql
    assert "derived" in sql
    assert "drop table" not in sql.lower()
    assert "alter table public.subscribers" not in sql
    assert "alter table public.seen_articles" not in sql
    assert "alter table public.articles" not in sql
    assert "create table if not exists public.subscribers" not in sql
    assert "create table if not exists public.articles" not in sql
    assert "delete from" not in sql.lower()
    assert "status in ('draft', 'review', 'approved')" in sql


def test_approved_status_migration_is_additive() -> None:
    sql = APPROVED.read_text(encoding="utf-8")

    assert "studio_objects_status_check" in sql
    assert "status in ('draft', 'review', 'approved')" in sql
    assert "drop table" not in sql.lower()
    assert "delete from" not in sql.lower()


def test_studio_delete_migration_only_grants_delete() -> None:
    sql = DELETE_GRANT.read_text(encoding="utf-8")

    assert "grant delete on public.studio_objects to service_role;" in sql
    assert "drop table public" not in sql.lower()
    assert "delete from" not in sql.lower()


def test_uncategorized_platform_migration_is_additive() -> None:
    sql = UNCATEGORIZED.read_text(encoding="utf-8")

    assert "studio_objects_platform_check" in sql
    assert "uncategorized" in sql
    assert "drop table public" not in sql.lower()
    assert "delete from" not in sql.lower()
