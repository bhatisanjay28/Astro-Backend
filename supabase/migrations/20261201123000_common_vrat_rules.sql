insert into public.festivals (id, name, name_hi, month_rule, source_url, is_sample)
values
  ('bb180d87-4d21-48b0-87eb-690393b5a7a9', 'Smarta Ekadashi', 'स्मार्त एकादशी',
    '{"kind":"smarta_ekadashi"}', 'https://www.drikpanchang.com/vrats/ekadashidates.html', false),
  ('4b9ad8e4-d892-43b5-abec-55995ef02a5d', 'Pradosh Vrat', 'प्रदोष व्रत',
    '{"kind":"pradosha"}', 'https://www.drikpanchang.com/vrats/pradoshdates.html', false),
  ('2fd6dd72-a816-4468-8508-5ffb5a1bb524', 'Sankashti Chaturthi', 'संकष्टी चतुर्थी',
    '{"kind":"sankashti_chaturthi"}', 'https://www.drikpanchang.com/vrats/sankashti-chaturthi-dates.html', false),
  ('59dadf0a-16e9-46ed-a3e8-48e7e7ebd708', 'Purnima Vrat', 'पूर्णिमा व्रत',
    '{"kind":"purnima_upavasa"}', 'https://www.drikpanchang.com/vrats/purnimasidates.html', false),
  ('430cc246-78b2-4f33-ab6e-2b509f9f0356', 'Darsha Amavasya', 'दर्श अमावस्या',
    '{"kind":"darsha_amavasya"}', 'https://www.drikpanchang.com/vrats/amavasyadates.html', false)
on conflict (id) do nothing;
