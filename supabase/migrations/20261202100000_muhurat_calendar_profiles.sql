-- Source-backed, calendar-only election profiles. Natal and regional review is tracked separately.
-- Retire only the original three seed samples. Keep their history for auditing.
update public.muhurat_rules
set is_active = false, updated_at = now()
where source_doc like 'SOURCE PLACEHOLDER%'
  and rule_name in ('avoid-mars-ruled-tithi-sample', 'avoid-tuesday-sample', 'avoid-rahu-kaal-sample');

with profiles as (
  select * from jsonb_to_recordset($profiles$
[
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000001","event_type":"marriage","source_doc":"https://www.drikpanchang.com/shubh-dates/info/choosing-auspicious-marriage-date.html","conditions":{"schema":1,"rules":[
    {"id":"nakshatra","kind":"nakshatra","values":[4,5,10,12,13,15,17,19,21,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.drikpanchang.com/panchang/nakshatra/auspicious-marriage-nakshatra.html"},
    {"id":"avoid_yoga","kind":"avoid_yoga","values":[1,6,9,10,13,15,17,19,27],"label":"Exclude restricted yogas","label_hi":"वर्जित योग छोड़ें","source":"https://www.drikpanchang.com/panchang/yoga/prohibited-marriage-yoga.html"},
    {"id":"avoid_karana","kind":"avoid_karana","values":["Vishti","Shakuni","Chatushpada","Naga"],"label":"Exclude restricted karanas","label_hi":"वर्जित करण छोड़ें","source":"https://www.drikpanchang.com/shubh-dates/info/choosing-auspicious-marriage-date.html"},
    {"id":"solar_sign","kind":"solar_sign","values":[1,2,3,8,10,11],"label":"Use an eligible solar month","label_hi":"मान्य सौर मास चुनें","source":"https://www.drikpanchang.com/shubh-dates/info/choosing-auspicious-marriage-date.html"},
    {"id":"month_type","kind":"month_type","values":["regular"],"label":"Exclude Adhika and Kshaya months","label_hi":"अधिक और क्षय मास छोड़ें","source":"https://www.drikpanchang.com/shubh-dates/info/choosing-auspicious-marriage-date.html"},
    {"id":"exclude_season","kind":"exclude_season","values":["chaturmas"],"label":"Exclude Chaturmas","label_hi":"चातुर्मास छोड़ें","source":"https://www.drikpanchang.com/shubh-dates/info/choosing-auspicious-marriage-date.html"},
    {"id":"clear_planets","kind":"clear_planets","values":["Jupiter","Venus"],"label":"Apply the Jupiter and Venus combustion limits","label_hi":"गुरु और शुक्र की अस्त सीमा लागू करें","source":"https://www.siva.sh/surya-siddhanta/9/6-10"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000002","event_type":"engagement","source_doc":"https://vedicreserve.miu.edu/jyotish/muhurta_cintamani.pdf#page=27","conditions":{"schema":1,"rules":[
    {"id":"nakshatra","kind":"nakshatra","values":[3,4,5,10,11,12,13,15,17,19,20,21,22,23,25,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://vedicreserve.miu.edu/jyotish/muhurta_cintamani.pdf#page=27"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000003","event_type":"griha_pravesh","source_doc":"https://www.drikpanchang.com/shubh-dates/griha-pravesh-dates-with-muhurat.html?geoname-id=1261481&year=2026","conditions":{"schema":1,"rules":[
    {"id":"nakshatra","kind":"nakshatra","values":[4,5,12,14,17,21,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.drikpanchang.com/shubh-dates/griha-pravesh-dates-with-muhurat.html?geoname-id=1261481&year=2026"},
    {"id":"weekday","kind":"weekday","values":[1,3,4,5,6],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://vedicreserve.miu.edu/jyotish/muhurta_cintamani.pdf#page=57"},
    {"id":"tithi","kind":"tithi","values":[1,2,3,5,6,7,8,10,11,12,13,15,16,17,18,20,21,22,23,25,26,27,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://vedicreserve.miu.edu/jyotish/muhurta_cintamani.pdf#page=57"},
    {"id":"lunar_month","kind":"lunar_month","values":["Vaisakha","Jyeshtha","Kartika","Margashirsha","Magha","Phalguna"],"label":"Use an eligible lunar month","label_hi":"मान्य चंद्र मास चुनें","source":"https://www.drikpanchang.com/shubh-dates/griha-pravesh-dates-with-muhurat.html?geoname-id=1261481&year=2026"},
    {"id":"month_type","kind":"month_type","values":["regular"],"label":"Exclude Adhika and Kshaya months","label_hi":"अधिक और क्षय मास छोड़ें","source":"https://www.drikpanchang.com/shubh-dates/griha-pravesh-dates-with-muhurat.html?geoname-id=1261481&year=2026"},
    {"id":"clear_planets","kind":"clear_planets","values":["Jupiter","Venus"],"label":"Apply the Jupiter and Venus combustion limits","label_hi":"गुरु और शुक्र की अस्त सीमा लागू करें","source":"https://www.siva.sh/surya-siddhanta/9/6-10"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000004","event_type":"vehicle","source_doc":"https://www.mypanchang.com/2026pdfs/2026Darwin-NT-Australia-HCA.pdf#page=2","conditions":{"schema":1,"rules":[
    {"id":"tithi","kind":"tithi","values":[3,4,5,7,10,11,13,15,18,19,20,22,25,26,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://www.mypanchang.com/2026pdfs/2026Darwin-NT-Australia-HCA.pdf#page=2"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,4,7,8,12,13,14,15,17,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.mypanchang.com/2026pdfs/2026Darwin-NT-Australia-HCA.pdf#page=2"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000005","event_type":"property","source_doc":"https://ved.bz/_jyotish/books/muhurtha.html","conditions":{"schema":1,"rules":[
    {"id":"weekday","kind":"weekday","values":[1,3,4,6],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://ved.bz/_jyotish/books/muhurtha.html"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,4,5,7,8,12,13,15,17,21,22,23,24,26],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://ved.bz/_jyotish/books/muhurtha.html"},
    {"id":"tithi","kind":"tithi","values":[1,2,3,5,6,7,8,10,11,12,13,15,16,17,18,20,21,22,23,25,26,27,28,30],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://ved.bz/_jyotish/books/muhurtha.html"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000006","event_type":"business","source_doc":"https://egyankosh.ac.in/bitstream/123456789/95212/1/Block-4.pdf#page=56","conditions":{"schema":1,"rules":[
    {"id":"weekday","kind":"weekday","values":[0,1,3,4,5,6],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://egyankosh.ac.in/bitstream/123456789/95212/1/Block-4.pdf#page=56"},
    {"id":"tithi","kind":"tithi","values":[1,2,3,5,6,7,8,10,11,12,13,15,16,17,18,20,21,22,23,25,26,27,28,30],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://egyankosh.ac.in/bitstream/123456789/95212/1/Block-4.pdf#page=56"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,4,5,8,12,13,14,17,21,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://egyankosh.ac.in/bitstream/123456789/95212/1/Block-4.pdf#page=56"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000007","event_type":"naamkaran","source_doc":"https://www.drikpanchang.com/shubh-dates/sanskara/namakarana/namakarana-dates-with-muhurat.html?date=19%2F11%2F2026","conditions":{"schema":1,"rules":[
    {"id":"weekday","kind":"weekday","values":[1,3,4,5],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/namakarana/namakarana-dates-with-muhurat.html?date=19%2F11%2F2026"},
    {"id":"tithi","kind":"tithi","values":[1,2,3,5,7,10,11,12,13,16,17,18,20,22,25,26,27,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/namakarana/namakarana-dates-with-muhurat.html?date=19%2F11%2F2026"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,4,5,7,8,12,13,14,15,17,21,22,23,24,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/namakarana/namakarana-dates-with-muhurat.html?date=19%2F11%2F2026"},
    {"id":"time_band","kind":"time_band","values":["before_aparahna"],"label":"Use the ceremony's daytime period","label_hi":"संस्कार की मान्य दिन अवधि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/namakarana/namakarana-dates-with-muhurat.html?date=19%2F11%2F2026"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000008","event_type":"mundan","source_doc":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026","conditions":{"schema":1,"rules":[
    {"id":"weekday","kind":"weekday","values":[1,3,4,5],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"tithi","kind":"tithi","values":[2,3,5,7,10,11,13,17,18,20,22,25,26,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,5,7,8,13,14,15,18,22,23,24,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"solar_sign","kind":"solar_sign","values":[1,2,3,10,11],"label":"Use an eligible solar month","label_hi":"मान्य सौर मास चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"time_band","kind":"time_band","values":["daylight"],"label":"Use the ceremony's daytime period","label_hi":"संस्कार की मान्य दिन अवधि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"month_type","kind":"month_type","values":["regular"],"label":"Exclude Adhika and Kshaya months","label_hi":"अधिक और क्षय मास छोड़ें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/mundana/mundana-dates-with-muhurat.html?date=17%2F10%2F2026"},
    {"id":"clear_planets","kind":"clear_planets","values":["Jupiter","Venus"],"label":"Apply the Jupiter and Venus combustion limits","label_hi":"गुरु और शुक्र की अस्त सीमा लागू करें","source":"https://www.siva.sh/surya-siddhanta/9/6-10"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000009","event_type":"annaprashan","source_doc":"https://www.drikpanchang.com/shubh-dates/sanskara/annaprashana/annaprashana-dates-with-muhurat.html?date=18%2F09%2F2026","conditions":{"schema":1,"rules":[
    {"id":"weekday","kind":"weekday","values":[1,3,4,5],"label":"Use an eligible weekday","label_hi":"मान्य वार चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/annaprashana/annaprashana-dates-with-muhurat.html?date=18%2F09%2F2026"},
    {"id":"tithi","kind":"tithi","values":[2,3,5,7,10,13,15,17,18,20,22,25,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/annaprashana/annaprashana-dates-with-muhurat.html?date=18%2F09%2F2026"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,4,5,7,8,12,13,14,15,17,21,22,23,24,26,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/annaprashana/annaprashana-dates-with-muhurat.html?date=18%2F09%2F2026"},
    {"id":"time_band","kind":"time_band","values":["before_midday"],"label":"Use the ceremony's daytime period","label_hi":"संस्कार की मान्य दिन अवधि चुनें","source":"https://www.drikpanchang.com/shubh-dates/sanskara/annaprashana/annaprashana-dates-with-muhurat.html?date=18%2F09%2F2026"}
  ]}},
  {"id":"c9b3747c-ab4c-41e6-8c82-000000000010","event_type":"travel","source_doc":"https://ved.bz/_jyotish/books/muhurtha.html","conditions":{"schema":1,"rules":[
    {"id":"tithi","kind":"tithi","values":[2,3,5,7,10,11,13,17,18,20,22,25,26,28],"label":"Use an eligible tithi","label_hi":"मान्य तिथि चुनें","source":"https://ved.bz/_jyotish/books/muhurtha.html"},
    {"id":"nakshatra","kind":"nakshatra","values":[1,5,7,8,13,17,19,22,23,27],"label":"Use an eligible nakshatra","label_hi":"मान्य नक्षत्र चुनें","source":"https://ved.bz/_jyotish/books/muhurtha.html"},
    {"id":"choghadiya","kind":"choghadiya","values":["Char","Shubh","Labh","Amrit"],"label":"Use a favourable travel Choghadiya","label_hi":"यात्रा के लिए अनुकूल चौघड़िया चुनें","source":"https://www.drikpanchang.com/muhurat/choghadiya.html"}
  ]}}
]
$profiles$::jsonb) as profile(id uuid, event_type text, source_doc text, conditions jsonb)
)
insert into public.muhurat_rules (id, event_type, rule_name, conditions, source_doc, is_active)
select id, event_type, 'calendar-screen-v1',
  jsonb_set(conditions, '{rules}', conditions->'rules' || $common$[{"id":"avoid_segment","kind":"avoid_segment","values":["rahu_kaal","yamaganda","gulika","durmuhurta","varjyam"],"label":"Exclude the daily avoidance periods","label_hi":"दैनिक वर्जित अवधियाँ छोड़ें","source":"https://www.drikpanchang.com/panchang/panchang-dina-shuddhi.html"}]$common$::jsonb)
  || '{"review":{"reviewer":"Vivek Sharma","date":"2026-12-02","revision":"db84c37"}}'::jsonb,
  source_doc, true
from profiles
on conflict (id) do nothing;
