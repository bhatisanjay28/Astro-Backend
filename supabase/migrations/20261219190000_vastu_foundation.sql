-- Vastu research foundation: additive, backend-only, no published release.
-- No anon policies; all accesses through Hono per D3/D12.
create table public.vastu_property_types (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{0,62}$'),
  parent_slug text references public.vastu_property_types(slug),
  label_en text not null,
  label_hi text not null,
  enabled boolean not null default true,
  sort_order integer not null default 0
);
create table public.vastu_space_types (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{0,62}$'),
  label_en text not null,
  label_hi text not null,
  safety_sensitive boolean not null default false,
  enabled boolean not null default true
);
create table public.vastu_sources (
  id uuid primary key default gen_random_uuid(),
  work_key text not null,
  title text not null,
  edition text not null,
  locator text not null,
  url text not null check (url ~ '^https://'),
  is_primary boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references public.admin_users(user_id),
  verification_note text,
  unique (work_key, edition, locator)
);
create table public.vastu_rule_revisions (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null check (rule_key ~ '^[A-Z][0-9]{2,6}$'),
  revision integer not null check (revision > 0),
  property_type text not null references public.vastu_property_types(slug),
  space_type text references public.vastu_space_types(slug),
  evidence_status text not null check (evidence_status in ('VERIFIED','DISPUTED','UNVERIFIED')),
  purpose text not null check (purpose in ('educational','evaluation','expert_only')),
  school text not null,
  predicate jsonb not null default '{}'::jsonb check (jsonb_typeof(predicate) = 'object'),
  copy jsonb not null check (jsonb_typeof(copy) = 'object'),
  source_ids uuid[] not null default '{}',
  workflow_status text not null default 'draft' check (workflow_status in ('draft','in_review','approved','rejected')),
  author_id uuid references public.admin_users(user_id),
  reviewed_by uuid references public.admin_users(user_id),
  reviewed_at timestamptz,
  review_note text,
  lock_version integer not null default 1 check (lock_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rule_key, revision),
  check (workflow_status <> 'approved' or
    (evidence_status = 'VERIFIED' and reviewed_by is not null and reviewed_at is not null
      and cardinality(source_ids) >= 2 and (author_id is null or reviewed_by <> author_id)))
);
create table public.vastu_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  schema_version integer not null check (schema_version > 0),
  content_hash text not null unique,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  released_by uuid not null references public.admin_users(user_id),
  created_at timestamptz not null default now()
);
create table public.vastu_active_release (
  singleton boolean primary key default true check (singleton),
  release_id uuid references public.vastu_releases(id),
  generation bigint not null default 0 check (generation >= 0),
  updated_at timestamptz not null default now()
);
insert into public.vastu_active_release(singleton) values (true);

create table public.vastu_report_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  version integer not null check (version > 0),
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  status text not null default 'draft' check (status in ('draft','approved','published','retired')),
  created_at timestamptz not null default now(),
  unique(template_key,version)
);

alter table public.consultation_requests add column vastu_details jsonb
  check (vastu_details is null or jsonb_typeof(vastu_details) = 'object');

alter table public.vastu_property_types enable row level security;
alter table public.vastu_space_types enable row level security;
alter table public.vastu_sources enable row level security;
alter table public.vastu_rule_revisions enable row level security;
alter table public.vastu_releases enable row level security;
alter table public.vastu_active_release enable row level security;
alter table public.vastu_report_templates enable row level security;

insert into public.vastu_property_types(slug,label_en,label_hi,sort_order) values
  ('residential','Residential','आवासीय',10),
  ('industrial','Industrial','औद्योगिक',20),
  ('office','Office and shop','कार्यालय एवं दुकान',30);
insert into public.vastu_space_types(slug,label_en,label_hi,safety_sensitive) values
  ('entrance','Entrance','प्रवेश द्वार',false),
  ('kitchen','Kitchen','रसोई',false),
  ('worship','Worship space','पूजा स्थान',false),
  ('bedroom','Bedroom','शयनकक्ष',false),
  ('living-room','Living room','बैठक',false),
  ('toilet','Washroom','शौचालय',true),
  ('machinery','Machinery','मशीनें',true),
  ('boiler','Boiler','बॉयलर',true),
  ('generator','Generator','जनरेटर',true),
  ('storage','Storage','भंडारण',false),
  ('reception','Reception','स्वागत कक्ष',false),
  ('meeting-room','Meeting room','बैठक कक्ष',false);
insert into public.vastu_sources(work_key,title,edition,locator,url,is_primary) values
 ('brihat-samhita','Bṛhat Saṃhitā','N. Chidambaram Iyer translation','53.118','https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html',true),
 ('agni-purana','Agni Purāṇa','N. Gangadharan translation','106.18–19','https://www.wisdomlib.org/hinduism/book/the-agni-purana/d/doc1083336.html',true);
-- VERIFIED research status does not imply independent source/translation sign-off.
-- Source verification fields intentionally remain NULL and no active release is set.
insert into public.vastu_rule_revisions(rule_key,revision,property_type,space_type,evidence_status,purpose,school,predicate,copy,source_ids)
select 'R03',1,'residential','kitchen','VERIFIED','evaluation','Classical dwelling and palace arrangement',
 '{"kind":"preferred_zones","model":"compass8","zones":["SE"]}'::jsonb,
 '{"en":{"aligned":"The kitchen lies in the southeast, an arrangement described in Bṛhat Saṃhitā 53.118 and Agni Purāṇa 106.18.","different":"Your kitchen is in another direction. The cited texts describe a southeast arrangement.","practical":"Changes to gas, wiring or plumbing require qualified review."},"hi":{"aligned":"रसोई दक्षिण-पूर्व में है। इस विन्यास का वर्णन बृहत्संहिता 53.118 और अग्निपुराण 106.18 में है।","different":"आपकी रसोई अन्य दिशा में है। उद्धृत ग्रंथ दक्षिण-पूर्व का विन्यास बताते हैं।","practical":"गैस, वायरिंग या पाइप व्यवस्था में बदलाव के लिए योग्य विशेषज्ञ की समीक्षा आवश्यक है।"}}'::jsonb,
 array_agg(id order by work_key) from public.vastu_sources where work_key in ('brihat-samhita','agni-purana');
insert into public.vastu_rule_revisions(rule_key,revision,property_type,space_type,evidence_status,purpose,school,predicate,copy,source_ids)
select 'R07',1,'residential','worship','VERIFIED','evaluation','Classical dwelling and palace arrangement',
 '{"kind":"preferred_zones","model":"compass8","zones":["NE"]}'::jsonb,
 '{"en":{"aligned":"Your worship space lies in the northeast, a placement described by the two cited historical works.","different":"Your worship space is in another direction. The cited historical arrangement is northeast.","practical":"If you wish, choose a convenient safe movable location, or keep the space as it is."},"hi":{"aligned":"आपका पूजा स्थान उत्तर-पूर्व में है। दोनों उद्धृत ऐतिहासिक ग्रंथों में इस स्थान का वर्णन है।","different":"आपका पूजा स्थान अन्य दिशा में है। उद्धृत ऐतिहासिक विन्यास उत्तर-पूर्व का है।","practical":"इच्छा हो तो सुविधाजनक और सुरक्षित चल स्थान चुनें अथवा वर्तमान व्यवस्था रखें।"}}'::jsonb,
 array_agg(id order by work_key) from public.vastu_sources where work_key in ('brihat-samhita','agni-purana');

-- Localized editorial content is backend-owned; all rows remain draft.
create table public.vastu_pages (
  slug text not null check (slug ~ '^[a-z][a-z0-9/-]{0,100}$'),
  lang text not null check (lang in ('en','hi')),
  title text not null,
  description text not null,
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  status text not null default 'draft' check (status in ('draft','published','retired')),
  reviewed_by uuid references public.admin_users(user_id),
  reviewed_at timestamptz,
  review_note text,
  check (status <> 'published' or (reviewed_by is not null and reviewed_at is not null and review_note is not null)),
  primary key (slug,lang)
);
alter table public.vastu_pages enable row level security;
insert into public.vastu_pages (slug,lang,title,description,sections) values
('home','en','Understand your space through Vastu','Explore the directions, traditional planning concepts and consultation options.','[{"title":"Residential","text":"Homes, flats, plots and villas. Explore traditional arrangements.","href":"/vastu/residential/"},{"title":"Industrial","text":"Discuss the scope of a factory, workshop or warehouse with a qualified professional.","href":"/vastu/industrial/"},{"title":"Office & Shop","text":"Prepare for a discussion about your workspace.","href":"/vastu/office/"},{"title":"Free tools","text":"Find a direction and understand measurement uncertainty.","href":"/vastu/tools/"},{"title":"Learn Vastu","text":"Explore the traditional planning vocabulary.","href":"/vastu/learn/"},{"title":"Consultation","text":"Request an enquiry about the scope of your property.","href":"/vastu/consultation/"}]'),
('home','hi','वास्तु की दृष्टि से अपने स्थान को समझें','दिशाओं, पारंपरिक नियोजन अवधारणाओं और परामर्श विकल्पों के बारे में जानें।','[{"title":"आवासीय वास्तु","text":"घर, फ्लैट और भूखंड के पारंपरिक विन्यास जानें।","href":"/vastu/residential/"},{"title":"औद्योगिक वास्तु","text":"कारखाना, कार्यशाला या गोदाम के दायरे पर योग्य विशेषज्ञ से चर्चा करें।","href":"/vastu/industrial/"},{"title":"कार्यालय एवं दुकान","text":"अपने कार्यस्थल के बारे में चर्चा की तैयारी करें।","href":"/vastu/office/"},{"title":"निःशुल्क उपकरण","text":"दिशा और मापन की अनिश्चितता समझें।","href":"/vastu/tools/"},{"title":"वास्तु सीखें","text":"पारंपरिक नियोजन शब्दावली जानें।","href":"/vastu/learn/"},{"title":"परामर्श","text":"अपनी संपत्ति के विषय में परामर्श अनुरोध भेजें।","href":"/vastu/consultation/"}]'),
('residential','en','Residential Vastu','Understand the layout and orientation of your home or flat.','[{"title":"Start with the property scope","text":"Record the boundaries of your home. For a flat, distinguish the unit entrance and building gate."},{"title":"Traditional room arrangements","text":"Bṛhat Saṃhitā (53.118) and Agni Purāṇa (106.18–19) describe a southeast cooking space and northeast worship space in their historical building contexts.","sources":[{"title":"Bṛhat Saṃhitā 53","url":"https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html"},{"title":"Agni Purāṇa 106","url":"https://www.wisdomlib.org/hinduism/book/the-agni-purana/d/doc1083336.html"}]},{"title":"Find your direction","text":"Enter a known bearing or discuss your actual layout.","href":"/vastu/tools/direction/"}]'),
('residential','hi','आवासीय वास्तु','अपने घर या फ्लैट का विन्यास और दिशा समझें।','[{"title":"संपत्ति के दायरे से आरंभ करें","text":"अपने घर की सीमा लिखें। फ्लैट के प्रवेश द्वार और भवन के मुख्य द्वार को अलग समझें।"},{"title":"पारंपरिक कक्ष विन्यास","text":"बृहत्संहिता (53.118) और अग्निपुराण (106.18–19) संबंधित ऐतिहासिक भवन संदर्भों में दक्षिण-पूर्व में रसोई तथा उत्तर-पूर्व में पूजा स्थान बताते हैं।","sources":[{"title":"बृहत्संहिता 53","url":"https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html"},{"title":"अग्निपुराण 106","url":"https://www.wisdomlib.org/hinduism/book/the-agni-purana/d/doc1083336.html"}]},{"title":"दिशा ज्ञात करें","text":"ज्ञात कोण दें या अपने वास्तविक विन्यास पर चर्चा करें।","href":"/vastu/tools/direction/"}]'),
('industrial','en','Industrial Vastu','Prepare an enquiry about a factory, warehouse or workshop.','[{"title":"Describe your facility","text":"Record the site boundary, gates, occupied areas and existing services. Qualified professionals are responsible for machinery, power, structure, fire safety and environmental decisions."},{"title":"Request consultation","text":"Discuss the scope with your chosen professional. No automated industrial layout assessment is offered.","href":"/vastu/consultation/"}]'),
('industrial','hi','औद्योगिक वास्तु','कारखाना, गोदाम या कार्यशाला के बारे में परामर्श की तैयारी करें।','[{"title":"परिसर का विवरण दें","text":"स्थल की सीमा, प्रवेश मार्ग, उपयोग क्षेत्र और मौजूदा सेवाएं लिखें। मशीनों, विद्युत, संरचना, अग्नि सुरक्षा तथा पर्यावरण संबंधी निर्णय योग्य विशेषज्ञों के हैं।"},{"title":"परामर्श अनुरोध","text":"चुने हुए विशेषज्ञ से दायरे पर चर्चा करें। स्वचालित औद्योगिक विन्यास आकलन उपलब्ध नहीं है।","href":"/vastu/consultation/"}]'),
('office','en','Office & Shop Vastu','Prepare for a discussion about your workplace.','[{"title":"Understand your workspace","text":"Identify the main entrance, reception, work areas and access routes. Note whether the space is rented, occupied or still planned."},{"title":"Request consultation","text":"Discuss available practical choices. Accessibility, fire exits and electrical or clinic systems require appropriate professional review.","href":"/vastu/consultation/"}]'),
('office','hi','कार्यालय एवं दुकान वास्तु','अपने कार्यस्थल के विषय में चर्चा की तैयारी करें।','[{"title":"अपने कार्यस्थल को समझें","text":"मुख्य द्वार, स्वागत कक्ष, कार्य क्षेत्र और आवागमन मार्ग पहचानें। बताएं कि स्थान किराये का है, उपयोग में है या अभी योजना में है।"},{"title":"परामर्श अनुरोध","text":"उपलब्ध व्यावहारिक विकल्पों पर चर्चा करें। सुगम्यता, अग्नि निकास, विद्युत या क्लिनिक व्यवस्था योग्य विशेषज्ञ तय करें।","href":"/vastu/consultation/"}]'),
('tools','en','Free Vastu tools','Explore geometry and traditional room observations.','[{"title":"Direction finder","text":"Enter a known bearing and uncertainty to identify compass sectors.","href":"/vastu/tools/direction/"},{"title":"Residential checklist","text":"Review rooms against an approved release, if available.","href":"/vastu/tools/checklist/"}]'),
('tools','hi','निःशुल्क वास्तु उपकरण','दिशाओं और पारंपरिक कक्ष अवलोकनों को समझें।','[{"title":"दिशा ज्ञात करें","text":"दिशा क्षेत्र पहचानने के लिए ज्ञात कोण और अनिश्चितता दें।","href":"/vastu/tools/direction/"},{"title":"आवासीय कक्ष सूची","text":"उपलब्ध अनुमोदित नियम संस्करण से कक्षों की समीक्षा करें।","href":"/vastu/tools/checklist/"}]'),
('learn','en','Learn Vastu','Explore historical planning and directional vocabulary.','[{"title":"Vastu Purusha Mandala","text":"A traditional planning diagram with different classical grid sizes."},{"title":"Brahmasthan","text":"The sacred central allocation of the traditional grid.","sources":[{"title":"Bṛhat Saṃhitā","url":"https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html"},{"title":"Mānasāra","url":"https://www.wisdomlib.org/hinduism/book/manasara-english-translation/d/doc421053.html"}]},{"title":"Griha Pravesh Muhurat","text":"Explore the existing Muhurat finder.","href":"/muhurat/#finder-h"}]'),
('learn','hi','वास्तु सीखें','ऐतिहासिक नियोजन और दिशा की शब्दावली जानें।','[{"title":"वास्तु पुरुष मंडल","text":"विभिन्न प्राचीन ग्रिड आकारों वाला पारंपरिक नियोजन आरेख।"},{"title":"ब्रह्मस्थान","text":"पारंपरिक ग्रिड का पवित्र मध्य भाग।","sources":[{"title":"बृहत्संहिता","url":"https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html"},{"title":"मानसार","url":"https://www.wisdomlib.org/hinduism/book/manasara-english-translation/d/doc421053.html"}]},{"title":"गृह प्रवेश मुहूर्त","text":"मौजूदा मुहूर्त खोजक देखें।","href":"/muhurat/#finder-h"}]'),
('consultation','en','Vastu consultation','Prepare a request for review of your property.','[{"title":"What to include","text":"Property type, city, preferred language and a short description of the areas you wish to discuss. Do not send sensitive plans unless secure intake is available."}]'),
('consultation','hi','वास्तु परामर्श','अपनी संपत्ति की समीक्षा के लिए अनुरोध तैयार करें।','[{"title":"क्या जानकारी दें","text":"संपत्ति का प्रकार, शहर, पसंदीदा भाषा और चर्चा वाले क्षेत्रों का संक्षिप्त विवरण। सुरक्षित सुविधा के बिना निजी योजना न भेजें।"}]');

-- Import all remaining research entries as non-evaluating, unpublished records.
insert into public.vastu_property_types(slug,label_en,label_hi,enabled,sort_order) values ('shared','Shared concepts','साझा अवधारणाएँ',false,0);
insert into public.vastu_rule_revisions(rule_key,revision,property_type,evidence_status,purpose,school,predicate,copy) values
('C01',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Educational; choose grid by source/context.","research_topic":"All, mandala","candidate":"Classical grid planning includes 9×9 and 8×8 diagrams","evidence":"B 42–55; G ch XLVI 81/64 diagrams; M7","strength":"VERIFIED H"}}'),
('C02',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Educational overlay. No condemnation of existing centre use.","research_topic":"All, centre","candidate":"Central region assigned to Brahmā; nine cells on 9×9, four on 8×8","evidence":"B 46–47,55; M7 incl 8th/9th plans; G ch XLVI","strength":"VERIFIED H"}}'),
('C03',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No auspicious score or predictions.","research_topic":"All, perimeter","candidate":"32 outer divine assignments, with entry placements differentiated","evidence":"B 42–45,71–75; G XLVI (outer list); M7","strength":"VERIFIED H for perimeter concept"}}'),
('C04',1,'shared','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Show historical differences only; mapping not ready.","research_topic":"All, entry pada","candidate":"Exact favourable/never-favourable padas in every direction","evidence":"B 71–75; G XLVI alternative zodiac-based doors; M7 translation variations","strength":"DISPUTED M"}}'),
('C05',1,'shared','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Geometry overlay with named directions only.","research_topic":"All, 16 zones","candidate":"Modern radial scheme and attributes","evidence":"MahaVastu school publication; no independent equivalent classical text","strength":"UNVERIFIED L"}}'),
('C06',1,'shared','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Explain elements culturally; reserve map.","research_topic":"All, five elements","candidate":"Fixed cardinal element map and 16-zone energies","evidence":"B 118 and A 18–19 support partial room locations only; benchmark diagrams","strength":"UNVERIFIED L"}}'),
('C07',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Descriptive topic; no rejection of irregular property.","research_topic":"Plot shape","candidate":"Quadrangular sites considered in traditional siting","evidence":"M4 2–3; B 115 considers irregularity negatively","strength":"VERIFIED H limited"}}'),
('C08',1,'shared','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Describe terrain; professional drainage review.","research_topic":"Plot slope","candidate":"Level or west-high preferences differ","evidence":"B 116 generally level and allows slight E/N elevation; M4 2–3 W elevation for people, S for gods","strength":"DISPUTED M"}}'),
('C09',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Record road orientation/distance; no harm inference.","research_topic":"Roads","candidate":"Direct road alignment and junctions are considered historically","evidence":"B 76–78 (distance exception); M4 27; S secondary","strength":"VERIFIED H topic"}}'),
('C10',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Modern measurement via NOAA N; educational only.","research_topic":"Measurement","candidate":"Accurate compass quarters traditionally determined","evidence":"M6 29–47; B 42 cardinal grid; M6 notes Mayamata VI 1–28 parallel","strength":"VERIFIED H for orientation significance"}}'),
('C11',1,'shared','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No facing prohibition; collect facing and location separately.","research_topic":"Facing","candidate":"N/E/W/S all have entrance alternatives, particular preference varies","evidence":"B 71–75; M6 87–90; G ch XLVI sign-based passage","strength":"DISPUTED M"}}'),
('C12',1,'shared','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Do not issue automatic warning.","research_topic":"Centre","candidate":"Always empty, no beam, toilet or wall","evidence":"B 46–47, 78 centre/door; M7 deity assignment, no verified universal modern occupancy rule","strength":"UNVERIFIED L"}}'),
('C13',1,'shared','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No tool until rule and calculation validated.","research_topic":"Birth data","candidate":"Lucky property direction computed from chart","evidence":"G XLVI ambiguous sign sequence; B 71–75 separate entry approach","strength":"UNVERIFIED L"}}'),
('C14',1,'shared','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Link existing Muhurat for verified available event types; no date guarantee.","research_topic":"Construction rite","candidate":"Traditional ground preparation and rite at chosen auspicious time","evidence":"B 98–99; G XLVI ritual before construction; M6 117–120","strength":"VERIFIED H on tradition, B explicitly mentions auspicious time"}}'),
('R01',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"General door maintenance and adequate clear opening.","research_topic":"Main entrance","candidate":"Location matters; all facings evaluated differently","evidence":"C03, C04, C11","strength":"DISPUTED M for preference"}}'),
('R02',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Use daylight, ventilation and access preference.","research_topic":"Living room","candidate":"N/E or NW proposed by modern guides","evidence":"Housing.com guide, Vastu16 methodology; primary corroboration absent","strength":"UNVERIFIED L"}}'),
('R04',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No universal negative finding; do not require relocation.","research_topic":"Kitchen","candidate":"SE only / NW or N alternatives","evidence":"B 118/A 18 SE; P cites source variation; Manasara excerpt locator [kitchen](https://www.wisdomlib.org/concept/kitchen) points to NE/N context","strength":"DISPUTED M (secondary locator for alternatives)"}}'),
('R05',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No special head-of-family classification as rule.","research_topic":"Master bedroom","candidate":"SW dominant modern practice; S in historical passage","evidence":"B 118 SW household goods; A 18 S bedchamber; Vastu16/Housing modern SW","strength":"DISPUTED M"}}'),
('R06',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No child outcome claims.","research_topic":"Children''s bedroom","candidate":"W, NW, SW or E depending on modern advisor","evidence":"A 18 generic bedchamber S; Housing guide SW; Vastu16 methodology W/NW/E/S","strength":"DISPUTED M modern schools"}}'),
('R08',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Generic maintenance; no fixed compass ban.","research_topic":"Toilet","candidate":"NW/W favoured or NE avoided","evidence":"B 119 water-body omens do not specify modern toilet; G XLVI W water room ritual context; Vastu16 school split","strength":"UNVERIFIED L"}}'),
('R09',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Fire/egress and building rules only.","research_topic":"Staircase","candidate":"S/W/SW or clockwise arrangement","evidence":"no primary house staircase direction verified; modern guides differ","strength":"UNVERIFIED L"}}'),
('R10',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Structural engineer.","research_topic":"Overhead tank","candidate":"SW heavy water storage","evidence":"B 119 water bodies, no overhead load direction; modern convention","strength":"UNVERIFIED L"}}'),
('R11',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Hydrogeology, sanitation and permissions.","research_topic":"Borewell / underground tank","candidate":"N or NE direction","evidence":"B 119 describes pieces of water with predictions, G W water storage differs in kind; no modern borewell rule","strength":"UNVERIFIED L"}}'),
('R12',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Fall protection, ventilation, local codes.","research_topic":"Balcony","candidate":"N/E open frontage","evidence":"B 20–21 verandah types, not modern balcony orientation","strength":"UNVERIFIED L"}}'),
('R13',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No generic store placement penalty.","research_topic":"Store","candidate":"N general store; SW household utensils","evidence":"B 118 SW household implements; A 19 N store; G XLVI N general store in sacred building context","strength":"DISPUTED M generic store; distinguish goods and building type"}}'),
('R14',1,'residential','VERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Educational; no automatic extension to warehouse.","research_topic":"Granary","candidate":"NW grain storage","evidence":"B 118; A 19","strength":"VERIFIED H historical granary only"}}'),
('R15',1,'residential','DISPUTED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Expert survey for actual site.","research_topic":"Plot","candidate":"C07–C09 apply to historic site context","evidence":"B, M4","strength":"VERIFIED H only shape/road topics; slope disputed"}}'),
('R16',1,'residential','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Distinguish unit, block, plot, floor; collect scope before advice.","research_topic":"Flat vs independent house","candidate":"Apply plot-wide rule to flat boundary and floors","evidence":"historic sources concern different building types, modern flat-specific mapping unsourced","strength":"UNVERIFIED L"}}'),
('I01',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Layout efficiency, site design and approvals.","research_topic":"Plant / plot shape","candidate":"Quadrangular plot","evidence":"B 115; M4 2–3 concerns classical site, not industrial plant","strength":"UNVERIFIED L for modern plant"}}'),
('I02',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Vehicle turning, emergency access, security.","research_topic":"Main gate","candidate":"N/E or selected padas","evidence":"B 71–75 domestic; A 2–3 city gates","strength":"UNVERIFIED L industrial mapping"}}'),
('I03',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Office needs and professional review.","research_topic":"Administration","candidate":"SW or N office","evidence":"A 11 western historical offices/officials; no factory admin rule","strength":"UNVERIFIED L"}}'),
('I04',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Engineering load, vibration, service access.","research_topic":"Machinery","candidate":"S/W/SW heavy machines","evidence":"A 6 metallurgy SE city district, unrelated to heavy machinery","strength":"UNVERIFIED L"}}'),
('I05',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Process engineer, fire and fuel regulations.","research_topic":"Boiler / furnace","candidate":"SE","evidence":"A 6 smith districts and A 18/B 118 cooking analogy","strength":"UNVERIFIED L for machinery"}}'),
('I06',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Material compatibility, load and logistics.","research_topic":"Raw materials","candidate":"SW or W","evidence":"B 118 household goods SW; no industrial scope","strength":"UNVERIFIED L"}}'),
('I07',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Inventory flow, fire and storage standards.","research_topic":"Finished goods","candidate":"NW dispatch/stock","evidence":"B 118 A 19 granary NW; warehouse modern extrapolation","strength":"UNVERIFIED L"}}'),
('I08',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Water quality, environmental approvals.","research_topic":"Water / effluent","candidate":"NE water; SW/SSW discharge","evidence":"B 119 water-body topic only; no effluent passage","strength":"UNVERIFIED L"}}'),
('I09',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Licensed electrical engineer, clearance, fire safety.","research_topic":"Generator / transformer","candidate":"SE","evidence":"B/A kitchen analogy, no contemporary electrical standards source","strength":"UNVERIFIED L"}}'),
('I10',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Access control and emergency routes.","research_topic":"Parking / security","candidate":"NW parking, gate cabin","evidence":"No classical vehicle or modern security layout rule verified","strength":"UNVERIFIED L"}}'),
('I11',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Welfare, inclusivity, labour and sanitation standards.","research_topic":"Workers'' areas","candidate":"N/E welfare rooms","evidence":"A historical occupation allocations involve social groups; no modern workplace rule","strength":"UNVERIFIED L"}}'),
('I12',1,'industrial','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Infrastructure, capacity, environmental and design review.","research_topic":"Expansion","candidate":"Keep N/E open","evidence":"B/M4 discuss site planning, no modern expansion guidance","strength":"UNVERIFIED L"}}'),
('O01',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Record separate building gate and unit entrance.","research_topic":"Entrance","candidate":"N/E and pada","evidence":"C04 C11 historical doors; no verified commercial adaptation","strength":"UNVERIFIED L"}}'),
('O02',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Accessible and unobstructed welcome area.","research_topic":"Reception","candidate":"NE/E","evidence":"Primary evidence absent","strength":"UNVERIFIED L"}}'),
('O03',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"User choice and ergonomic design.","research_topic":"Owner / MD cabin","candidate":"SW and N/E-facing desk","evidence":"A 11 western officials, no comparable workplace desk source","strength":"UNVERIFIED L"}}'),
('O04',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"No financial outcome promise.","research_topic":"Accounts and cash","candidate":"N or SE","evidence":"A 18 treasury E; B 118 treasury NW; no modern cash/ledger rule","strength":"DISPUTED M analogues, UNVERIFIED modern placement"}}'),
('O05',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Functional workflow.","research_topic":"Sales","candidate":"NW or N","evidence":"A 9 NE mercantile community, no sales desk rule","strength":"UNVERIFIED L"}}'),
('O06',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Access and acoustics.","research_topic":"Meeting","candidate":"W/NW","evidence":"Primary evidence absent","strength":"UNVERIFIED L"}}'),
('O07',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Traditional cooking preference only in context; no relocation.","research_topic":"Pantry","candidate":"SE","evidence":"B 118 A 18 cooking, modern office pantry differs","strength":"UNVERIFIED L for office pantry"}}'),
('O08',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Sanitation, accessibility, plumbing.","research_topic":"Washrooms","candidate":"W/NW","evidence":"R08, no modern office rule","strength":"UNVERIFIED L"}}'),
('O09',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Electrical/fire/thermal/security engineering.","research_topic":"Server room","candidate":"SE or S","evidence":"No historical data centre equivalent","strength":"UNVERIFIED L"}}'),
('O10',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Egress and code.","research_topic":"Staircase","candidate":"SW/W","evidence":"R09","strength":"UNVERIFIED L"}}'),
('O11',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Actual circulation, accessibility and security.","research_topic":"Shop counter","candidate":"N/E-facing","evidence":"A 9 merchant locality, no counter direction","strength":"UNVERIFIED L"}}'),
('O12',1,'office','UNVERIFIED','educational','Mary research draft','{}','{"hi":{},"en":{"scope":"Stability, visibility, safe clear aisles.","research_topic":"Display","candidate":"S/W heavy or E/N light","evidence":"Primary evidence absent","strength":"UNVERIFIED L"}}');

insert into public.vastu_report_templates(template_key,version,sections) values
('room-report',1,'[{"key":"overview","en":"Your property","hi":"आपकी संपत्ति"},{"key":"measurements","en":"Direction measurements","hi":"दिशा का मापन"},{"key":"findings","en":"Traditional observations","hi":"पारंपरिक अवलोकन"},{"key":"unknowns","en":"Needs more information","hi":"अधिक जानकारी आवश्यक"},{"key":"practical-options","en":"Practical choices","hi":"व्यावहारिक विकल्प"},{"key":"references","en":"References and rule edition","hi":"संदर्भ और नियम संस्करण"}]');

-- Supabase default grants include TRUNCATE, which is outside RLS. Restrict
-- the new tables to backend service-role CRUD even if defaults grant more.
revoke all on table
  public.vastu_property_types,
  public.vastu_space_types,
  public.vastu_sources,
  public.vastu_rule_revisions,
  public.vastu_releases,
  public.vastu_active_release,
  public.vastu_report_templates,
  public.vastu_pages
from public, anon, authenticated, service_role;
grant select, insert, update, delete on table
  public.vastu_property_types,
  public.vastu_space_types,
  public.vastu_sources,
  public.vastu_rule_revisions,
  public.vastu_releases,
  public.vastu_active_release,
  public.vastu_report_templates,
  public.vastu_pages
to service_role;
