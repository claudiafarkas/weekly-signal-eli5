-- Paste into the Supabase SQL editor once. Safe to run again.
-- Row level security is on with no policies, so the anon and publishable keys
-- cannot read or write these tables. The service-role key bypasses it.
--
-- Existing tables stay as they are. The articles, pipeline_runs, and
-- newsletter_editions tables are additive. A later owner_id column can be
-- added to any of them without changing these keys.

create table if not exists public.subscribers (
  email text primary key check (email = lower(email)),
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create table if not exists public.seen_articles (
  article_id text primary key,
  sent_at timestamptz not null default now()
);

-- One story, keyed by the same article_id the pipeline already uses:
-- the first 16 hex characters of SHA-256 of the normalized URL.
-- Feed fields can be stored as soon as a story is downloaded. Model scores
-- and explanations stay empty until a later run fills them.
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

-- One pipeline attempt. A row can be opened at start with only started_at,
-- trigger, and status. Counts, error text, and mail_sent can be filled later.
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

-- The HTML of one issue, plus the article ids that issue carried.
-- sent_at stays empty until mail actually goes out.
create table if not exists public.newsletter_editions (
  id uuid primary key default gen_random_uuid(),
  pipeline_run_id uuid references public.pipeline_runs (id),
  html text not null,
  article_ids text[] not null
    check (cardinality(article_ids) >= 1),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.subscribers enable row level security;
alter table public.seen_articles enable row level security;
alter table public.articles enable row level security;
alter table public.pipeline_runs enable row level security;
alter table public.newsletter_editions enable row level security;

-- The secret key acts as service_role. That role bypasses row level security,
-- but it still needs table privileges. New projects do not grant those
-- automatically.
grant select, insert, update on public.subscribers to service_role;
grant select, insert on public.seen_articles to service_role;
grant select, insert, update on public.articles to service_role;
grant select, insert, update on public.pipeline_runs to service_role;
grant select, insert, update on public.newsletter_editions to service_role;
