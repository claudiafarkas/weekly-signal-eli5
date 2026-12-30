-- Lets the operator desk delete stored studio pieces.
-- Safe to run again. Does not drop tables or rewrite article rows.
-- Paste into the Supabase SQL editor for project weeklysignal
-- (host rvrtgenecnypjxpjvsue.supabase.co).

grant delete on public.studio_objects to service_role;
