-- 20261208100000_audit_batch2_ops.sql
-- Audit fix batch 2 (S31):
--  - AUD-012: astrologers.availability_label_hi for bilingual availability strings
--  - AUD-020: composite index on horoscopes matching the public grid query
--  - AUD-030: panchang_warm_log table for panchang warm cron observability in /health

-- AUD-012
alter table public.astrologers
  add column if not exists availability_label_hi text;

-- AUD-020
create index if not exists horoscopes_public_grid_idx
  on public.horoscopes (period, lang, status, date_key);

-- AUD-030
create table if not exists public.panchang_warm_log (
  id           uuid primary key default gen_random_uuid(),
  ran_at       timestamptz not null default now(),
  status       text not null check (status in ('success', 'partial', 'failed')),
  cities_total int not null default 0,
  warmed       int not null default 0,
  pruned_ok    boolean not null default false,
  duration_ms  int not null default 0,
  error        text
);

create index if not exists panchang_warm_log_ran_at_idx
  on public.panchang_warm_log (ran_at desc);

alter table public.panchang_warm_log enable row level security;
-- No public/anon policies: backend service role only (D3/D12).
