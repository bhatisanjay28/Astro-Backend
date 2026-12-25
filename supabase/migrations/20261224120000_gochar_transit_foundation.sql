-- Gochar transit foundation (Phase 5, additive only).
-- No destructive ALTER on existing tables. RLS enabled; no anon/authenticated policies.
-- Service role (Worker) is the only data path.

create table if not exists public.transit_editions (
  year integer primary key,
  status text not null check (status in ('draft','in_review','published','archived')),
  generated_at timestamptz,
  published_at timestamptz,
  published_by text,
  published_revision text,
  library_revision text,
  engine_version text,
  generator_version text,
  rollover_at timestamptz,
  lock_version integer not null default 1,
  is_fallback boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transit_events (
  id text primary key,
  year integer not null references public.transit_editions(year) on delete cascade,
  kind text not null,
  planet text not null,
  start_utc timestamptz not null,
  end_utc timestamptz,
  public_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists transit_events_year_idx on public.transit_events(year, start_utc);

create table if not exists public.transit_internal_events (
  id text primary key,
  year integer not null references public.transit_editions(year) on delete cascade,
  kind text not null,
  planet text not null,
  start_utc timestamptz not null,
  end_utc timestamptz,
  internal_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists transit_internal_events_year_idx on public.transit_internal_events(year, start_utc);

create table if not exists public.transit_verification_ledger (
  year integer not null,
  event_id text not null,
  kind text not null,
  planet text not null,
  start_utc timestamptz not null,
  end_utc timestamptz,
  all_pass boolean not null default false,
  tolerance_seconds integer not null default 0,
  internal_checks jsonb not null default '{}'::jsonb,
  primary key (year, event_id)
);
create index if not exists transit_verification_ledger_year_idx on public.transit_verification_ledger(year, kind);

create table if not exists public.transit_copy_library (
  copy_key text primary key,
  family text not null,
  subfamily text,
  placeholders text[] not null default '{}',
  schema_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transit_copy_translations (
  copy_key text not null references public.transit_copy_library(copy_key) on delete cascade,
  lang text not null check (lang in ('en','hi')),
  body text not null,
  status text not null check (status in ('draft','in_review','approved')),
  body_hash text,
  updated_by text,
  updated_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  primary key (copy_key, lang)
);

create table if not exists public.transit_edition_copy (
  year integer not null references public.transit_editions(year) on delete cascade,
  section_key text not null,
  lang text not null check (lang in ('en','hi')),
  body jsonb not null default '{}'::jsonb,
  origin text not null check (origin in ('generated','editorial')),
  review_status text not null check (review_status in ('draft','in_review','approved')),
  content_hash text,
  updated_by text,
  updated_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  lock_version integer not null default 1,
  primary key (year, section_key, lang)
);

create table if not exists public.transit_edition_snapshots (
  revision text primary key,
  year integer not null references public.transit_editions(year) on delete cascade,
  lang text not null check (lang in ('en','hi')),
  payload jsonb not null,
  library_revision text,
  created_at timestamptz not null default now(),
  created_by text
);
create index if not exists transit_edition_snapshots_year_idx on public.transit_edition_snapshots(year, lang, created_at desc);

create table if not exists public.transit_overrides (
  id uuid primary key default gen_random_uuid(),
  year integer not null references public.transit_editions(year) on delete cascade,
  event_id text,
  field text not null,
  override_value jsonb not null,
  reason text not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by text,
  revoked_reason text
);
create index if not exists transit_overrides_year_idx on public.transit_overrides(year, created_at desc);

create table if not exists public.transit_generation_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('cron','manual','admin')),
  years integer[] not null,
  status text not null check (status in ('running','ok','failed','blocked')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer,
  actor_id text,
  counts jsonb not null default '{}'::jsonb,
  violations jsonb not null default '[]'::jsonb,
  error_code text,
  message text,
  engine_version text,
  generator_version text
);
create index if not exists transit_generation_runs_started_idx on public.transit_generation_runs(started_at desc);

create table if not exists public.transit_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  severity text not null check (severity in ('warning','critical')),
  year integer,
  message text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  emailed_at timestamptz
);
create unique index if not exists transit_alerts_open_unique
  on public.transit_alerts (kind, coalesce(year, 0))
  where resolved_at is null;

alter table public.transit_editions enable row level security;
alter table public.transit_events enable row level security;
alter table public.transit_internal_events enable row level security;
alter table public.transit_verification_ledger enable row level security;
alter table public.transit_copy_library enable row level security;
alter table public.transit_copy_translations enable row level security;
alter table public.transit_edition_copy enable row level security;
alter table public.transit_edition_snapshots enable row level security;
alter table public.transit_overrides enable row level security;
alter table public.transit_generation_runs enable row level security;
alter table public.transit_alerts enable row level security;
