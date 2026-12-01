alter table public.festivals
  add column source_url text,
  add column observance_scope text check (observance_scope in ('IN'));

create table public.festival_catalog_editions (
  id text primary key,
  title text not null,
  source_url text not null,
  from_date date not null,
  through_date date not null,
  check (from_date <= through_date)
);

alter table public.festival_catalog_editions enable row level security;
grant select on public.festival_catalog_editions to service_role;

update public.festivals
set source_url = 'https://www.slbsrsv.ac.in/sites/default/files/Panchang_2025-26.pdf#page=80'
where id = '3b036842-d916-474d-834e-c777aad3f1fd';
