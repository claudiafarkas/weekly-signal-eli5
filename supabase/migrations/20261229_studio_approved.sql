-- Additive studio status. Safe to run again.
-- Approved never publishes. It only marks a stored piece as reviewed.

alter table public.studio_objects drop constraint if exists studio_objects_status_check;
alter table public.studio_objects
  add constraint studio_objects_status_check
  check (status in ('draft', 'review', 'approved'));
