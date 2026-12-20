-- Persistence and paid-service readiness. All access through the backend.
-- No upload is enabled by this migration; quarantine and scanner integration
-- are required before a plan can be read or marked clean.
create table public.vastu_properties (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.consultation_requests(id),
  property_type text not null references public.vastu_property_types(slug),
  extent text not null check (extent in ('plot','building','unit')),
  facing jsonb check(facing is null or jsonb_typeof(facing)='object'),
  plot_shape text,
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create table public.vastu_property_floors (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.vastu_properties(id),
  floor_key text not null,
  outline jsonb check(outline is null or jsonb_typeof(outline)='array'),
  north_reference jsonb check(north_reference is null or jsonb_typeof(north_reference)='object'),
  unique(property_id,floor_key)
);
create table public.vastu_property_spaces (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.vastu_property_floors(id),
  space_type text not null references public.vastu_space_types(slug),
  measured_direction jsonb check(measured_direction is null or jsonb_typeof(measured_direction)='object'),
  polygon jsonb check(polygon is null or jsonb_typeof(polygon)='array'),
  user_confirmed boolean not null default false
);
create table public.vastu_plan_uploads (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.consultation_requests(id),
  object_key text not null unique,
  mime text check(mime in ('image/png','image/jpeg','application/pdf')),
  size_bytes bigint check(size_bytes between 0 and 5242880),
  sha256 text,
  state text not null default 'invited' check(state in ('invited','uploading','quarantine','clean','rejected','deleted')),
  invite_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consent_at timestamptz,
  notice_version text,
  retention_until timestamptz,
  scanner_result text,
  created_at timestamptz not null default now(),
  check(state <> 'clean' or (scanner_result='clean' and sha256 is not null and size_bytes > 0))
);
create table public.vastu_expert_assignments (
  expert_id uuid not null references public.admin_users(user_id),
  property_type text not null references public.vastu_property_types(slug),
  approved_by uuid not null references public.admin_users(user_id),
  credential_ref text not null,
  eligible boolean not null default false,
  expires_at timestamptz,
  primary key(expert_id,property_type)
);
create table public.vastu_expert_reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.consultation_requests(id),
  property_id uuid not null references public.vastu_properties(id),
  reviewer_id uuid not null references public.admin_users(user_id),
  state text not null default 'draft' check(state in ('draft','in_review','approved','retired')),
  findings jsonb not null default '[]' check(jsonb_typeof(findings)='array'),
  professional_referrals jsonb not null default '[]' check(jsonb_typeof(professional_referrals)='array'),
  revision integer not null default 1,
  approved_by uuid references public.admin_users(user_id),
  approved_at timestamptz,
  approval_note text,
  created_at timestamptz not null default now(),
  check (state <> 'approved' or (approved_by is not null and approved_by <> reviewer_id and approved_at is not null and approval_note is not null))
);
create table public.vastu_reports (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.consultation_requests(id),
  review_id uuid references public.vastu_expert_reviews(id),
  release_id uuid not null references public.vastu_releases(id),
  template_version_id uuid not null references public.vastu_report_templates(id),
  engine_version text not null,
  input_snapshot jsonb not null check(jsonb_typeof(input_snapshot)='object'),
  results_snapshot jsonb not null check(jsonb_typeof(results_snapshot)='object'),
  lang text not null check(lang in ('en','hi')),
  issued_at timestamptz not null default now(),
  retention_until timestamptz,
  pdf_object_key text unique,
  pdf_hash text,
  unique(review_id,release_id,template_version_id,lang)
);
create table public.vastu_orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.consultation_requests(id),
  report_id uuid references public.vastu_reports(id),
  product_key text not null,
  amount_minor bigint not null check(amount_minor>=0),
  tax_minor bigint not null check(tax_minor>=0 and tax_minor<=amount_minor),
  currency text not null default 'INR' check(currency ~ '^[A-Z]{3}$'),
  price_version text not null,
  provider text,
  provider_order_id text unique,
  status text not null default 'draft' check(status in ('draft','pending','paid','failed','refunded','cancelled')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create table public.vastu_payment_events (
 provider_event_id text primary key,
 order_id uuid not null references public.vastu_orders(id),
 kind text not null,
 payload_digest text not null,
 received_at timestamptz not null default now()
);
create table public.vastu_invoices (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.vastu_orders(id),
 invoice_no text not null unique,
 amount_minor bigint not null check(amount_minor>=0),
 currency text not null default 'INR' check(currency ~ '^[A-Z]{3}$'),
 issued_at timestamptz not null default now(),
 retained_until timestamptz
);

alter table public.vastu_properties enable row level security;
alter table public.vastu_property_floors enable row level security;
alter table public.vastu_property_spaces enable row level security;
alter table public.vastu_plan_uploads enable row level security;
alter table public.vastu_expert_assignments enable row level security;
alter table public.vastu_expert_reviews enable row level security;
alter table public.vastu_reports enable row level security;
alter table public.vastu_orders enable row level security;
alter table public.vastu_payment_events enable row level security;
alter table public.vastu_invoices enable row level security;
create index vastu_plan_uploads_request_idx on public.vastu_plan_uploads(request_id);
create index vastu_plan_expiry_idx on public.vastu_plan_uploads(expires_at,state);
create index vastu_reviews_request_idx on public.vastu_expert_reviews(request_id);
create index vastu_reports_request_idx on public.vastu_reports(request_id);

-- Supabase default grants include TRUNCATE, which is outside RLS. Restrict
-- the new tables to backend service-role CRUD even if defaults grant more.
revoke all on table
  public.vastu_properties,
  public.vastu_property_floors,
  public.vastu_property_spaces,
  public.vastu_plan_uploads,
  public.vastu_expert_assignments,
  public.vastu_expert_reviews,
  public.vastu_reports,
  public.vastu_orders,
  public.vastu_payment_events,
  public.vastu_invoices
from public, anon, authenticated, service_role;
grant select, insert, update, delete on table
  public.vastu_properties,
  public.vastu_property_floors,
  public.vastu_property_spaces,
  public.vastu_plan_uploads,
  public.vastu_expert_assignments,
  public.vastu_expert_reviews,
  public.vastu_reports,
  public.vastu_orders,
  public.vastu_payment_events,
  public.vastu_invoices
to service_role;
