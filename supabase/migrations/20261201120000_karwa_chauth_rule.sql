-- Dharmasindhu rule published by Shri Lal Bahadur Shastri National Sanskrit University,
-- Panchang 2025–26, p. 78: https://www.slbsrsv.ac.in/sites/default/files/Panchang_2025-26.pdf#page=80
-- IMD 1948 Saka: https://packolkata.imd.gov.in/panchang/en/kartika
insert into public.festivals (id, name, name_hi, month_rule, description, is_sample)
values (
  '3b036842-d916-474d-834e-c777aad3f1fd',
  'Karwa Chauth',
  'करवा चौथ',
  '{"kind":"moonrise_chaturthi","amanta_month":"Ashwin"}'::jsonb,
  null,
  false
)
on conflict (id) do nothing;
