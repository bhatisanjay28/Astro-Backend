-- 20261204120000_inbox_revamp.sql — S29: Inbox → request-management revamp.
-- Owner decisions (docs/plan/inbox-revamp.md):
--   D1: 5-status config-driven workflow (new/in_progress/waiting_on_client/
--       resolved/closed); the shipped verify-before-close gate is retired.
--   D2: backfill PRESERVES meaning — contacted/scheduled→in_progress,
--       completed→resolved, closed/cancelled→closed (messages: read→
--       in_progress, cancelled→closed). Nothing resets to 'new' literally.
--   D3: attachments render-ready (schema + admin read now; public upload is a
--       follow-up story).
--
-- ADDITIVE + one status remap. No column is dropped; no row is deleted.
-- Pre-migration JSON backup: qa/evidence/inbox-revamp/
-- pre-migration-backup-2026-12-03.json (7 request rows, 0 notes).
--
-- updated_at is maintained by a BEFORE UPDATE trigger (created AFTER the
-- backfills, so they are not stamped) — makes the API's optimistic-lock
-- token honest even for updates made outside the inbox routes.

-- 1. Workflow columns on all three request tables.
alter table public.consultation_requests
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists priority text not null default 'normal',
  add column if not exists read_at timestamptz,
  add column if not exists read_by uuid references public.admin_users (user_id) on delete set null;

alter table public.puja_requests
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists priority text not null default 'normal',
  add column if not exists read_at timestamptz,
  add column if not exists read_by uuid references public.admin_users (user_id) on delete set null;

alter table public.contact_messages
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists priority text not null default 'normal',
  add column if not exists read_at timestamptz,
  add column if not exists read_by uuid references public.admin_users (user_id) on delete set null,
  add column if not exists assignee_id uuid references public.admin_users (user_id) on delete set null,
  -- 0015 only gave these to the two booking tables; the new workflow needs
  -- them on messages too (resolution note on resolve/close).
  add column if not exists closed_reason text,
  add column if not exists closed_at timestamptz;

alter table public.consultation_requests
  add constraint consultation_requests_priority_check
  check (priority in ('low', 'normal', 'high', 'urgent'));
alter table public.puja_requests
  add constraint puja_requests_priority_check
  check (priority in ('low', 'normal', 'high', 'urgent'));
alter table public.contact_messages
  add constraint contact_messages_priority_check
  check (priority in ('low', 'normal', 'high', 'urgent'));

-- 2. Status model migration (D1+D2): widen → remap → tighten, one transaction
-- per table. Constraint names kept from 0015.
alter table public.consultation_requests
  drop constraint if exists consultation_requests_status_check;
alter table public.consultation_requests
  add constraint consultation_requests_status_check
  check (status in ('new', 'contacted', 'scheduled', 'completed', 'closed', 'cancelled',
                    'in_progress', 'waiting_on_client', 'resolved'));

update public.consultation_requests set
  status = case status
    when 'contacted' then 'in_progress'
    when 'scheduled' then 'in_progress'
    when 'completed' then 'resolved'
    when 'cancelled' then 'closed'
    else status end,
  closed_reason = coalesce(closed_reason,
    case when status = 'cancelled' then 'cancelled (pre-revamp status)' end),
  closed_at = coalesce(closed_at,
    case when status in ('closed', 'cancelled') then created_at end)
where status in ('contacted', 'scheduled', 'completed', 'cancelled');

alter table public.consultation_requests
  drop constraint consultation_requests_status_check;
alter table public.consultation_requests
  add constraint consultation_requests_status_check
  check (status in ('new', 'in_progress', 'waiting_on_client', 'resolved', 'closed'));

alter table public.puja_requests
  drop constraint if exists puja_requests_status_check;
alter table public.puja_requests
  add constraint puja_requests_status_check
  check (status in ('new', 'contacted', 'scheduled', 'completed', 'closed', 'cancelled',
                    'in_progress', 'waiting_on_client', 'resolved'));

update public.puja_requests set
  status = case status
    when 'contacted' then 'in_progress'
    when 'scheduled' then 'in_progress'
    when 'completed' then 'resolved'
    when 'cancelled' then 'closed'
    else status end,
  closed_reason = coalesce(closed_reason,
    case when status = 'cancelled' then 'cancelled (pre-revamp status)' end),
  closed_at = coalesce(closed_at,
    case when status in ('closed', 'cancelled') then created_at end)
where status in ('contacted', 'scheduled', 'completed', 'cancelled');

alter table public.puja_requests
  drop constraint puja_requests_status_check;
alter table public.puja_requests
  add constraint puja_requests_status_check
  check (status in ('new', 'in_progress', 'waiting_on_client', 'resolved', 'closed'));

alter table public.contact_messages
  drop constraint if exists contact_messages_status_check;
alter table public.contact_messages
  add constraint contact_messages_status_check
  check (status in ('new', 'read', 'closed', 'cancelled',
                    'in_progress', 'waiting_on_client', 'resolved'));

update public.contact_messages set
  status = case status
    when 'read' then 'in_progress'
    when 'cancelled' then 'closed'
    else status end,
  closed_reason = coalesce(closed_reason,
    case when status = 'cancelled' then 'cancelled (pre-revamp status)' end),
  closed_at = coalesce(closed_at,
    case when status in ('closed', 'cancelled') then created_at end)
where status in ('read', 'cancelled');

alter table public.contact_messages
  drop constraint contact_messages_status_check;
alter table public.contact_messages
  add constraint contact_messages_status_check
  check (status in ('new', 'in_progress', 'waiting_on_client', 'resolved', 'closed'));

-- 3. Backfill updated_at = created_at (history has no edit times; every
-- existing row starts unread and normal priority by column defaults).
update public.consultation_requests set updated_at = created_at;
update public.puja_requests set updated_at = created_at;
update public.contact_messages set updated_at = created_at;

-- 4. Maintain updated_at on ANY update (optimistic-lock token stays honest
-- even for updates from other routes). Created after the backfills.
create or replace function public.touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists consultation_requests_touch on public.consultation_requests;
create trigger consultation_requests_touch
  before update on public.consultation_requests
  for each row execute function public.touch_updated_at();

drop trigger if exists puja_requests_touch on public.puja_requests;
create trigger puja_requests_touch
  before update on public.puja_requests
  for each row execute function public.touch_updated_at();

drop trigger if exists contact_messages_touch on public.contact_messages;
create trigger contact_messages_touch
  before update on public.contact_messages
  for each row execute function public.touch_updated_at();

-- 5. Notes gain edit history (author-only edit is enforced in the API;
-- deletion is SOFT so the audit layer keeps the trail — owner rule).
alter table public.request_notes
  add column if not exists updated_at timestamptz,
  add column if not exists deleted_at timestamptz;

-- 6. Attachments (D3: render-ready; public form upload is a follow-up).
-- Written/read only through the backend (service role) — RLS floor with no
-- policies, same as the horoscope automation tables.
create table if not exists public.request_attachments (
  id uuid primary key default gen_random_uuid(),
  request_kind text not null check (request_kind in ('consultation', 'puja', 'message')),
  request_id uuid not null,
  file_name text not null,
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  storage_path text not null unique,
  uploaded_by uuid references public.admin_users (user_id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists request_attachments_request_idx
  on public.request_attachments (request_kind, request_id);
alter table public.request_attachments enable row level security;

-- 7. In-app admin notifications (assigned/mentioned/new_request/status).
-- Read and written only through the backend API.
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.admin_users (user_id) on delete cascade,
  kind text not null check (kind in ('assigned', 'mentioned', 'new_request', 'status')),
  request_kind text check (request_kind in ('consultation', 'puja', 'message')),
  request_id uuid,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists admin_notifications_user_idx
  on public.admin_notifications (user_id, read_at, created_at desc);
alter table public.admin_notifications enable row level security;

-- 8. Indexes for the new access patterns + the activity timeline lookups.
create index if not exists consultation_requests_status_created_idx
  on public.consultation_requests (status, created_at desc);
create index if not exists consultation_requests_assignee_idx
  on public.consultation_requests (assignee_id);
create index if not exists consultation_requests_read_at_idx
  on public.consultation_requests (read_at);

create index if not exists puja_requests_status_created_idx
  on public.puja_requests (status, created_at desc);
create index if not exists puja_requests_assignee_idx
  on public.puja_requests (assignee_id);
create index if not exists puja_requests_read_at_idx
  on public.puja_requests (read_at);

create index if not exists contact_messages_status_created_idx
  on public.contact_messages (status, created_at desc);
create index if not exists contact_messages_assignee_idx
  on public.contact_messages (assignee_id);
create index if not exists contact_messages_read_at_idx
  on public.contact_messages (read_at);

create index if not exists audit_log_entity_idx
  on public.audit_log (entity, entity_id, created_at desc);

-- 9. Unified list view: cross-kind pagination/sort/search/counters in ONE
-- PostgREST query. Read-only (never updated through PostgREST; row PATCHes
-- go to the underlying tables). Owner's postgres + service_role keep select;
-- browser roles are revoked — the view would otherwise bypass the request
-- tables' RLS (Postgres views run with owner privileges by default).
create or replace view public.admin_inbox_requests as
select
  'consultation'::text as kind,
  c.id,
  c.name,
  c.phone,
  c.email,
  c.topic as subject,
  c.priority,
  -- semantic sort key (alphabetical ordering of low/normal/high/urgent is
  -- meaningless, and PostgREST cannot custom-order a text column)
  case c.priority when 'urgent' then 4 when 'high' then 3
                  when 'normal' then 2 when 'low' then 1 else 0 end as priority_rank,
  c.status,
  c.assignee_id,
  c.read_at,
  c.is_test,
  c.archived_at,
  c.created_at,
  c.updated_at
from public.consultation_requests c
union all
select
  'puja'::text as kind,
  p.id,
  p.name,
  p.phone,
  p.email,
  coalesce(pj.name, 'Puja request') as subject,
  p.priority,
  case p.priority when 'urgent' then 4 when 'high' then 3
                  when 'normal' then 2 when 'low' then 1 else 0 end as priority_rank,
  p.status,
  p.assignee_id,
  p.read_at,
  p.is_test,
  p.archived_at,
  p.created_at,
  p.updated_at
from public.puja_requests p
left join public.pujas pj on pj.id = p.puja_id
union all
select
  'message'::text as kind,
  m.id,
  m.name,
  null::text as phone,
  m.email,
  m.subject,
  m.priority,
  case m.priority when 'urgent' then 4 when 'high' then 3
                  when 'normal' then 2 when 'low' then 1 else 0 end as priority_rank,
  m.status,
  m.assignee_id,
  m.read_at,
  m.is_test,
  m.archived_at,
  m.created_at,
  m.updated_at
from public.contact_messages m;

revoke select on table public.admin_inbox_requests from public, anon, authenticated;

-- 10. Settings seeds (on conflict do nothing — never clobbers owner edits).
-- inbox.workflow is the D1 default; editable via the Settings registry
-- (structural re-validation lives in the backend lib).
insert into public.site_settings (key, value) values
  ('inbox.workflow', '{
    "statuses": ["new", "in_progress", "waiting_on_client", "resolved", "closed"],
    "transitions": {
      "new": ["in_progress", "closed"],
      "in_progress": ["waiting_on_client", "resolved", "closed"],
      "waiting_on_client": ["in_progress", "resolved", "closed"],
      "resolved": ["closed", "new"],
      "closed": ["new"]
    }
  }'::jsonb),
  ('inbox.auto_assignment', '{"enabled": false, "strategy": "round_robin"}'::jsonb),
  ('inbox.email_notify', 'false'::jsonb)
on conflict (key) do nothing;
