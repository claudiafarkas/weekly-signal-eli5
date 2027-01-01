-- Adds an Uncategorized studio column for stories saved from Research.
-- Safe to run again. Does not drop tables or rewrite article rows.
-- Paste into the Supabase SQL editor for project weeklysignal
-- (host rvrtgenecnypjxpjvsue.supabase.co).

alter table public.studio_objects drop constraint if exists studio_objects_platform_check;
alter table public.studio_objects
  add constraint studio_objects_platform_check
  check (platform in ('tiktok', 'x', 'medium', 'pinterest', 'github', 'newsletter', 'uncategorized'));
