-- Additive Phase 5 migration for the live weeklysignal project.
-- Safe to run again. Does not drop or rewrite existing article, run, or
-- edition rows. Paste into the Supabase SQL editor for project weeklysignal
-- (host rvrtgenecnypjxpjvsue.supabase.co).
--
-- Studio objects are stored only when the source article already exists.
-- Lineage edges are recorded only when both ends already exist.
-- Platforms are categories. Nothing here publishes.

create table if not exists public.studio_objects (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('brief', 'concept', 'draft')),
  platform text not null
    check (platform in ('tiktok', 'x', 'medium', 'pinterest', 'github', 'newsletter')),
  source_article_id text not null references public.articles (article_id),
  parent_id uuid references public.studio_objects (id),
  title text not null,
  body text,
  status text not null default 'draft'
    check (status in ('draft', 'review', 'approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.content_items drop constraint if exists content_items_kind_check;
alter table public.content_items drop constraint if exists content_items_check;
alter table public.content_items
  add constraint content_items_kind_check
  check (kind in ('article', 'pipeline_run', 'newsletter_edition', 'brief', 'concept', 'draft'));
alter table public.content_items
  add constraint content_items_check
  check (
    (kind = 'article' and source_key ~ '^[0-9a-f]{16}$')
    or (
      kind in ('pipeline_run', 'newsletter_edition', 'brief', 'concept', 'draft')
      and source_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  );

alter table public.content_relationships drop constraint if exists content_relationships_relation_check;
alter table public.content_relationships
  add constraint content_relationships_relation_check
  check (relation in ('produced', 'included', 'derived'));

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

drop trigger if exists studio_objects_record_lineage on public.studio_objects;
create trigger studio_objects_record_lineage
after insert or update of kind, source_article_id, parent_id on public.studio_objects
for each row execute procedure public.record_studio_lineage_trigger();

alter table public.studio_objects enable row level security;

grant select, insert, update on public.studio_objects to service_role;
grant execute on function public.content_source_exists(text, text) to service_role;
grant execute on function public.record_studio_lineage(public.studio_objects) to service_role;
