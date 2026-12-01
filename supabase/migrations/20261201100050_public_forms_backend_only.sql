-- Public forms are written by the backend Worker with its service-role key.
-- Remove the browser-role insert path so database writes go through Worker
-- validation, rate limiting, and Turnstile.
drop policy if exists consultation_requests_public_insert on public.consultation_requests;
drop policy if exists puja_requests_public_insert on public.puja_requests;
drop policy if exists contact_public_insert on public.contact_messages;
drop policy if exists newsletter_public_insert on public.newsletter_subscribers;

revoke insert on table
  public.consultation_requests,
  public.puja_requests,
  public.contact_messages,
  public.newsletter_subscribers
from public, anon, authenticated;
