-- Additive Phase 1 migration for the live weeklysignal project.
-- Safe to run again. Does not drop or rewrite subscribers or seen_articles.
-- Paste into the Supabase SQL editor for project weeklysignal
-- (host rvrtgenecnypjxpjvsue.supabase.co).

create table if not exists public.articles (
  article_id text primary key
    check (article_id ~ '^[0-9a-f]{16}$'),
  source_id text not null,
  publisher text not null,
  title text not null,
  url text not null,
  published_at timestamptz,
  description text,
  content_excerpt text,
  importance smallint check (importance between 1 and 5),
  relevance smallint check (relevance between 1 and 5),
  learning smallint check (learning between 1 and 5),
  verdict text check (verdict in ('keep', 'drop', 'cut')),
  reason text,
  big_picture text,
  eli5 text,
  what_it_means text,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  trigger text not null
    check (trigger in ('schedule', 'manual', 'local')),
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed')),
  downloaded_count integer,
  kept_count integer,
  candidate_count integer,
  skipped_seen_count integer,
  scored_count integer,
  chosen_count integer,
  sent_count integer,
  error_text text,
  mail_sent boolean not null default false
);

create table if not exists public.newsletter_editions (
  id uuid primary key default gen_random_uuid(),
  pipeline_run_id uuid references public.pipeline_runs (id),
  html text not null,
  article_ids text[] not null
    check (cardinality(article_ids) >= 1),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.articles enable row level security;
alter table public.pipeline_runs enable row level security;
alter table public.newsletter_editions enable row level security;

grant select, insert, update on public.articles to service_role;
grant select, insert, update on public.pipeline_runs to service_role;
grant select, insert, update on public.newsletter_editions to service_role;
