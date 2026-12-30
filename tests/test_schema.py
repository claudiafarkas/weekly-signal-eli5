from pathlib import Path

SCHEMA = Path(__file__).resolve().parents[1] / "supabase" / "schema.sql"
MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "supabase"
    / "migrations"
    / "20261229_phase1_memory.sql"
)


def test_schema_keeps_subscribers_and_seen_articles() -> None:
    sql = SCHEMA.read_text(encoding="utf-8")

    assert "create table if not exists public.subscribers" in sql
    assert "email text primary key check (email = lower(email))" in sql
    assert "unsubscribe_token uuid not null unique default gen_random_uuid()" in sql
    assert "create table if not exists public.seen_articles" in sql
    assert "article_id text primary key" in sql
    assert "grant select, insert, update on public.subscribers to service_role;" in sql
    assert "grant select, insert on public.seen_articles to service_role;" in sql
    assert "drop table" not in sql.lower()


def test_schema_adds_memory_tables_with_rls_and_service_role_grants() -> None:
    sql = SCHEMA.read_text(encoding="utf-8")

    for table in ("articles", "pipeline_runs", "newsletter_editions"):
        assert f"create table if not exists public.{table}" in sql
        assert f"alter table public.{table} enable row level security;" in sql
        assert f"grant select, insert, update on public.{table} to service_role;" in sql

    assert "article_id text primary key" in sql
    assert "importance smallint check (importance between 1 and 5)" in sql
    assert "big_picture text" in sql
    assert "eli5 text" in sql
    assert "what_it_means text" in sql
    assert "started_at timestamptz not null default now()" in sql
    assert "mail_sent boolean not null default false" in sql
    assert "error_text text" in sql
    assert "html text not null" in sql
    assert "article_ids text[] not null" in sql
    assert "owner_id uuid" not in sql
    assert "create table if not exists public.users" not in sql
    assert "create table if not exists public.content_items" in sql
    assert "create table if not exists public.content_relationships" in sql
    assert "create table if not exists public.studio_objects" in sql
    assert "alter table public.content_items enable row level security;" in sql
    assert "alter table public.content_relationships enable row level security;" in sql
    assert "alter table public.studio_objects enable row level security;" in sql


def test_phase1_migration_is_additive() -> None:
    sql = MIGRATION.read_text(encoding="utf-8")

    assert "create table if not exists public.articles" in sql
    assert "create table if not exists public.pipeline_runs" in sql
    assert "create table if not exists public.newsletter_editions" in sql
    assert "drop table" not in sql.lower()
    assert "alter table public.subscribers" not in sql
    assert "alter table public.seen_articles" not in sql
    assert "create table if not exists public.subscribers" not in sql
    assert "create table if not exists public.seen_articles" not in sql
