-- Paste into the Supabase SQL editor once. Safe to run again.
-- Row level security is on with no policies, so the anon and publishable keys
-- cannot read or write either table. The service-role key bypasses it.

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

alter table public.subscribers enable row level security;
alter table public.seen_articles enable row level security;

-- The secret key acts as service_role. That role bypasses row level security,
-- but it still needs table privileges. New projects do not grant those
-- automatically.
grant select, insert, update on public.subscribers to service_role;
grant select, insert on public.seen_articles to service_role;
