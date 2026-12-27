-- Gochar recovery: preserve the existing edition and snapshot rows.
begin;
alter table public.transit_editions add column if not exists candidate_id text, add column if not exists lease_token text, add column if not exists lease_expires_at timestamptz, add column if not exists draft_status text not null default 'draft';
create table if not exists public.transit_generation_candidates (
  id text primary key, year integer not null references public.transit_editions(year),
  engine_version text not null, generator_version text not null, event_hash text not null,
  ledger_hash text not null, counts jsonb not null, saturn_segments jsonb not null,
  validation_method text not null, completed_at timestamptz not null default now()
);
alter table public.transit_events add column if not exists generation_id text, add column if not exists logical_event_id text;
alter table public.transit_internal_events add column if not exists generation_id text, add column if not exists logical_event_id text;
alter table public.transit_verification_ledger add column if not exists generation_id text, add column if not exists logical_event_id text, add column if not exists validation_method text;
create unique index if not exists transit_events_generation_logical_idx on public.transit_events(generation_id, logical_event_id);
create unique index if not exists transit_internal_events_generation_logical_idx on public.transit_internal_events(generation_id, logical_event_id);
create unique index if not exists transit_ledger_generation_logical_idx on public.transit_verification_ledger(generation_id, logical_event_id);
alter table public.transit_copy_translations add column if not exists lock_version integer not null default 1;
create table if not exists public.transit_library_revisions (
  revision text primary key, payload jsonb not null, counts jsonb not null,
  schema_version integer not null default 1, approved_by text not null,
  approved_at timestamptz not null default now()
);
alter table public.transit_edition_snapshots add column if not exists payload_hash text, add column if not exists candidate_id text, add column if not exists schema_version integer;
alter table public.transit_edition_snapshots drop constraint transit_edition_snapshots_pkey;
alter table public.transit_edition_snapshots add primary key (year, revision, lang);
alter table public.transit_generation_runs add column if not exists request_key text, add column if not exists heartbeat_at timestamptz, add column if not exists candidate_ids text[] not null default '{}';
alter table public.transit_overrides add column if not exists content_hash text, add column if not exists reviewed_at timestamptz, add column if not exists reviewed_by text;
create unique index if not exists transit_generation_runs_request_idx on public.transit_generation_runs(request_key) where request_key is not null;
create index if not exists transit_generation_runs_status_idx on public.transit_generation_runs(status, started_at desc);
alter table public.transit_alerts add column if not exists last_dispatch_at timestamptz, add column if not exists dispatch_count integer not null default 0, add column if not exists email_claimed_at timestamptz;
alter table public.transit_generation_candidates enable row level security;
alter table public.transit_library_revisions enable row level security;
revoke all on public.transit_generation_candidates, public.transit_library_revisions, public.transit_editions, public.transit_events, public.transit_internal_events, public.transit_verification_ledger, public.transit_copy_library, public.transit_copy_translations, public.transit_edition_copy, public.transit_edition_snapshots, public.transit_overrides, public.transit_generation_runs, public.transit_alerts from anon, authenticated;
grant select, insert, update, delete on public.transit_generation_candidates, public.transit_library_revisions, public.transit_editions, public.transit_events, public.transit_internal_events, public.transit_verification_ledger, public.transit_copy_library, public.transit_copy_translations, public.transit_edition_copy, public.transit_edition_snapshots, public.transit_overrides, public.transit_generation_runs, public.transit_alerts to service_role;
commit;
