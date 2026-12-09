-- 20261209100000_audit_batch3_learn_has_body.sql
-- Audit fix batch 3 (S32):
--  - AUD-035 (+046 column hygiene): learn_articles.has_body generated column so
--    the public list/translations/related selects stop shipping full content_md.
--    content_md is `not null default ''` (S27), so "has a body" means non-blank.

alter table public.learn_articles
  add column if not exists has_body boolean
  generated always as (btrim(content_md) <> '') stored;
