-- Additive Phase 4 migration for the live weeklysignal project.
-- Safe to run again. Does not drop or rewrite existing tables.
-- Paste into the Supabase SQL editor for project weeklysignal
-- (host rvrtgenecnypjxpjvsue.supabase.co).
--
-- Relationship rows are stored only when both ends already exist.
-- Today those ends are articles, pipeline runs, and newsletter editions.
-- Briefs, drafts, and social pieces are not created here.

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('article', 'pipeline_run', 'newsletter_edition')),
  source_key text not null,
  created_at timestamptz not null default now(),
  unique (kind, source_key),
  check (
    (kind = 'article' and source_key ~ '^[0-9a-f]{16}$')
    or (
      kind in ('pipeline_run', 'newsletter_edition')
      and source_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  )
);

create table if not exists public.content_relationships (
  id uuid primary key default gen_random_uuid(),
  from_item_id uuid not null references public.content_items (id),
  to_item_id uuid not null references public.content_items (id),
  relation text not null
    check (relation in ('produced', 'included')),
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

drop trigger if exists newsletter_editions_record_lineage on public.newsletter_editions;
create trigger newsletter_editions_record_lineage
after insert or update of pipeline_run_id, article_ids on public.newsletter_editions
for each row execute procedure public.record_edition_lineage_trigger();

alter table public.content_items enable row level security;
alter table public.content_relationships enable row level security;

grant select, insert, update on public.content_items to service_role;
grant select, insert, update on public.content_relationships to service_role;
grant execute on function public.content_source_exists(text, text) to service_role;
grant execute on function public.ensure_content_item(text, text) to service_role;
grant execute on function public.record_edition_lineage(public.newsletter_editions) to service_role;

-- Record only edges whose stored ends already exist. Missing articles are skipped.
select public.record_edition_lineage(edition)
from public.newsletter_editions as edition;
