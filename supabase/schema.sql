-- Paste into the Supabase SQL editor once. Safe to run again.
-- Row level security is on with no policies, so the anon and publishable keys
-- cannot read or write these tables. The service-role key bypasses it.
--
-- Existing tables stay as they are. The articles, pipeline_runs,
-- newsletter_editions, content_items, content_relationships, and
-- studio_objects tables are additive. A later owner_id column can be added
-- to any of them without changing these keys.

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

-- Briefs, concepts, and drafts. A row is stored only when the source article
-- already exists. Platforms are categories. Nothing here is published.
create table if not exists public.studio_objects (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('brief', 'concept', 'draft')),
  platform text not null
    check (platform in ('tiktok', 'x', 'medium', 'pinterest', 'github', 'newsletter', 'uncategorized')),
  source_article_id text not null references public.articles (article_id),
  parent_id uuid references public.studio_objects (id),
  title text not null,
  body text,
  status text not null default 'draft'
    check (status in ('draft', 'review', 'approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Lineage nodes. A row is stored only when the matching article, run,
-- edition, or studio object already exists. Later kinds can be added to the
-- check without rewriting these keys.
create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('article', 'pipeline_run', 'newsletter_edition', 'brief', 'concept', 'draft')),
  source_key text not null,
  created_at timestamptz not null default now(),
  unique (kind, source_key),
  check (
    (kind = 'article' and source_key ~ '^[0-9a-f]{16}$')
    or (
      kind in ('pipeline_run', 'newsletter_edition', 'brief', 'concept', 'draft')
      and source_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  )
);

-- One stored link. produced: a pipeline run produced a newsletter edition.
-- included: an article was included in a newsletter edition.
-- derived: a studio object was stored from an article or parent piece.
create table if not exists public.content_relationships (
  id uuid primary key default gen_random_uuid(),
  from_item_id uuid not null references public.content_items (id),
  to_item_id uuid not null references public.content_items (id),
  relation text not null
    check (relation in ('produced', 'included', 'derived')),
  created_at timestamptz not null default now(),
  unique (from_item_id, to_item_id, relation),
  check (from_item_id <> to_item_id)
);

create or replace function public.content_source_exists(kind text, source_key text)
returns boolean
language plpgsql
stable
as $$
begin
  if kind = 'article' then
    return exists (
      select 1 from public.articles where article_id = source_key
    );
  end if;
  if kind = 'pipeline_run' then
    if source_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return false;
    end if;
    return exists (
      select 1 from public.pipeline_runs where id = source_key::uuid
    );
  end if;
  if kind = 'newsletter_edition' then
    if source_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return false;
    end if;
    return exists (
      select 1 from public.newsletter_editions where id = source_key::uuid
    );
  end if;
  if kind in ('brief', 'concept', 'draft') then
    if source_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return false;
    end if;
    return exists (
      select 1 from public.studio_objects
      where id = source_key::uuid and studio_objects.kind = content_source_exists.kind
    );
  end if;
  return false;
end;
$$;

create or replace function public.enforce_content_item_source()
returns trigger
language plpgsql
as $$
begin
  if not public.content_source_exists(new.kind, new.source_key) then
    raise exception 'content item source does not exist';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_relationship_both_ends()
returns trigger
language plpgsql
as $$
declare
  from_kind text;
  from_key text;
  to_kind text;
  to_key text;
begin
  select kind, source_key into from_kind, from_key
  from public.content_items
  where id = new.from_item_id;
  if not found then
    raise exception 'relationship requires both ends to exist';
  end if;

  select kind, source_key into to_kind, to_key
  from public.content_items
  where id = new.to_item_id;
  if not found then
    raise exception 'relationship requires both ends to exist';
  end if;

  if not public.content_source_exists(from_kind, from_key)
     or not public.content_source_exists(to_kind, to_key) then
    raise exception 'relationship requires both ends to exist';
  end if;

  return new;
end;
$$;

create or replace function public.ensure_content_item(kind text, source_key text)
returns uuid
language plpgsql
as $$
declare
  item_id uuid;
begin
  if not public.content_source_exists(kind, source_key) then
    return null;
  end if;

  insert into public.content_items (kind, source_key)
  values (kind, source_key)
  on conflict (kind, source_key) do nothing;

  select id into item_id
  from public.content_items
  where content_items.kind = ensure_content_item.kind
    and content_items.source_key = ensure_content_item.source_key;

  return item_id;
end;
$$;

create or replace function public.record_edition_lineage(edition public.newsletter_editions)
returns void
language plpgsql
as $$
declare
  edition_item uuid;
  run_item uuid;
  article_item uuid;
  article_key text;
begin
  edition_item := public.ensure_content_item('newsletter_edition', edition.id::text);
  if edition_item is null then
    return;
  end if;

  if edition.pipeline_run_id is not null then
    run_item := public.ensure_content_item('pipeline_run', edition.pipeline_run_id::text);
    if run_item is not null then
      insert into public.content_relationships (from_item_id, to_item_id, relation)
      values (run_item, edition_item, 'produced')
      on conflict (from_item_id, to_item_id, relation) do nothing;
    end if;
  end if;

  if edition.article_ids is not null then
    foreach article_key in array edition.article_ids loop
      article_item := public.ensure_content_item('article', article_key);
      if article_item is not null then
        insert into public.content_relationships (from_item_id, to_item_id, relation)
        values (article_item, edition_item, 'included')
        on conflict (from_item_id, to_item_id, relation) do nothing;
      end if;
    end loop;
  end if;
end;
$$;

create or replace function public.record_edition_lineage_trigger()
returns trigger
language plpgsql
as $$
begin
  perform public.record_edition_lineage(new);
  return new;
end;
$$;

drop trigger if exists content_items_source_exists on public.content_items;
create trigger content_items_source_exists
before insert or update of kind, source_key on public.content_items
for each row execute procedure public.enforce_content_item_source();

drop trigger if exists content_relationships_both_ends on public.content_relationships;
create trigger content_relationships_both_ends
before insert or update of from_item_id, to_item_id on public.content_relationships
for each row execute procedure public.enforce_relationship_both_ends();

create or replace function public.record_studio_lineage(studio public.studio_objects)
returns void
language plpgsql
as $$
declare
  studio_item uuid;
  article_item uuid;
  parent_item uuid;
  parent_kind text;
begin
  studio_item := public.ensure_content_item(studio.kind, studio.id::text);
  if studio_item is null then
    return;
  end if;

  article_item := public.ensure_content_item('article', studio.source_article_id);
  if article_item is not null then
    insert into public.content_relationships (from_item_id, to_item_id, relation)
    values (article_item, studio_item, 'derived')
    on conflict (from_item_id, to_item_id, relation) do nothing;
  end if;

  if studio.parent_id is not null then
    select kind into parent_kind
    from public.studio_objects
    where id = studio.parent_id;
    if parent_kind is not null then
      parent_item := public.ensure_content_item(parent_kind, studio.parent_id::text);
      if parent_item is not null then
        insert into public.content_relationships (from_item_id, to_item_id, relation)
        values (parent_item, studio_item, 'derived')
        on conflict (from_item_id, to_item_id, relation) do nothing;
      end if;
    end if;
  end if;
end;
$$;

create or replace function public.record_studio_lineage_trigger()
returns trigger
language plpgsql
as $$
begin
  perform public.record_studio_lineage(new);
  return new;
end;
$$;

drop trigger if exists newsletter_editions_record_lineage on public.newsletter_editions;
create trigger newsletter_editions_record_lineage
after insert or update of pipeline_run_id, article_ids on public.newsletter_editions
for each row execute procedure public.record_edition_lineage_trigger();

drop trigger if exists studio_objects_record_lineage on public.studio_objects;
create trigger studio_objects_record_lineage
after insert or update of kind, source_article_id, parent_id on public.studio_objects
for each row execute procedure public.record_studio_lineage_trigger();

alter table public.studio_objects enable row level security;
alter table public.content_items enable row level security;
alter table public.content_relationships enable row level security;

grant select, insert, update, delete on public.studio_objects to service_role;
grant select, insert, update on public.content_items to service_role;
grant select, insert, update on public.content_relationships to service_role;
grant execute on function public.content_source_exists(text, text) to service_role;
grant execute on function public.ensure_content_item(text, text) to service_role;
grant execute on function public.record_edition_lineage(public.newsletter_editions) to service_role;
grant execute on function public.record_studio_lineage(public.studio_objects) to service_role;

select public.record_edition_lineage(edition)
from public.newsletter_editions as edition;
