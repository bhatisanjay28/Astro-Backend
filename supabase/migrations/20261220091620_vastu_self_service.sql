-- Owner-directed publication of an educational, text-checked release.
-- Preserve the distinction between editorial research and staff sign-off.
alter table public.vastu_releases alter column released_by drop not null;
alter table public.vastu_releases add column release_method text not null default 'staff'
  check (release_method in ('staff','owner_delegated_textual'));
alter table public.vastu_releases add column release_note text;
alter table public.vastu_releases add constraint vastu_release_provenance_check check (
  (release_method='staff' and released_by is not null) or
  (release_method='owner_delegated_textual' and released_by is null and nullif(btrim(release_note),'') is not null));

-- Only the two historically corroborated comparisons enter the snapshot.
-- Human approval fields on the original research candidates remain intact.
with payload as (
  select jsonb_build_object('schema_version',1,'version','classical-text-1',
    'property_types',(select jsonb_agg(slug order by slug) from public.vastu_property_types where enabled),
    'space_types',(select jsonb_agg(slug order by slug) from public.vastu_space_types where enabled),
    'rules',(select jsonb_agg(jsonb_build_object('rule_key',r.rule_key,'revision',r.revision,
      'property_type',r.property_type,'space_type',r.space_type,'evidence_status',r.evidence_status,
      'purpose',r.purpose,'school',r.school,'predicate',r.predicate,
      'copy',case when r.rule_key='R03' then jsonb_set(jsonb_set(r.copy,'{en,practical}',
        '"Keep everyday preparation convenient, with a clear work surface and accessible storage."'),
        '{hi,practical}','"रसोई में तैयारी की सुविधा, खाली कार्य सतह और सुलभ भंडारण रखें।"') else r.copy end,
      'sources',(select jsonb_agg(jsonb_build_object('work_key',s.work_key,'title',s.title,'edition',s.edition,
        'locator',s.locator,'url','https://vyotish.com/vastu/learn-'||s.work_key||'/',
        'is_primary',true,'verified',true) order by s.work_key) from public.vastu_sources s where s.id=any(r.source_ids))) order by r.rule_key)
      from public.vastu_rule_revisions r where r.rule_key in ('R03','R07') and r.revision=1 and r.evidence_status='VERIFIED')) as snapshot
), inserted as (
  insert into public.vastu_releases(version,schema_version,content_hash,snapshot,release_method,release_note)
  select 'classical-text-1',1,encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'),snapshot,
    'owner_delegated_textual','Owner-directed educational publication; Iyer 53.118 compared with GRETIL Sanskrit 52.116 and Agni Purana 106.18–19 with Sanskrit edition. Two historical preferences only; no human staff attestation.'
  from payload returning id
)
update public.vastu_active_release set release_id=inserted.id,generation=generation+1,updated_at=now()
from inserted where singleton and release_id is null;

-- Public pages use original internal explanations and root-relative references.
update public.vastu_pages set sections=replace(replace(replace(replace(sections::text,
  'https://www.wisdomlib.org/hinduism/book/brihat-samhita/d/doc229297.html','/vastu/learn-brihat-samhita/'),
  'https://www.wisdomlib.org/hinduism/book/the-agni-purana/d/doc1083336.html','/vastu/learn-agni-purana/'),
  'https://www.wisdomlib.org/hinduism/book/manasara-english-translation/d/doc421053.html','/vastu/learn-manasara/'),
  '/muhurat/#finder-h','/muhurat/?event=griha_pravesh#finder-h')::jsonb
where slug in ('learn','residential');

update public.vastu_pages set sections=jsonb_set(jsonb_set(sections,'{1,text}',to_jsonb(case when lang='en' then
  'Explore site boundaries, entrance routes, work zones and storage for factories, workshops and warehouses.' else 'कारखाने, कार्यशाला और गोदाम की सीमा, प्रवेश मार्ग, कार्य क्षेत्र और भंडारण समझें।' end)),
  '{2,text}',to_jsonb(case when lang='en' then 'Review entrances, reception, work areas and meeting spaces.' else 'प्रवेश द्वार, स्वागत कक्ष, कार्य क्षेत्र और बैठक स्थान समझें।' end)) where slug='home';
update public.vastu_pages set sections=jsonb_set(sections,'{1,text}',to_jsonb(case when lang='en' then
  'Classical texts describe southeast cooking and northeast worship. Use the checklist to compare these historical arrangements and explore practical room guidance.' else
  'प्राचीन ग्रंथ दक्षिण-पूर्व में रसोई और उत्तर-पूर्व में पूजा स्थान का वर्णन करते हैं। जाँच सूची से इन विन्यासों की तुलना और उपयोगी कक्ष मार्गदर्शन देखें।' end))
  || jsonb_build_array(jsonb_build_object('title',case when lang='en' then 'Room checklist' else 'कक्ष जाँच सूची' end,'text',case when lang='en' then 'Add your rooms and receive personalized layout observations.' else 'अपने कक्ष जोड़कर विन्यास का मार्गदर्शन प्राप्त करें।' end,'href','/vastu/tools/checklist/')) where slug='residential';
update public.vastu_pages set sections=jsonb_set(jsonb_set(sections,'{1,title}',to_jsonb(case when lang='en' then 'Room and workspace checklist' else 'कक्ष और कार्यस्थल जाँच सूची' end)),
  '{1,text}',to_jsonb(case when lang='en' then 'Review individual rooms, their directions and practical arrangements for all three property types.' else 'तीनों संपत्ति प्रकारों के कक्षों की दिशा और उपयोगी विन्यास देखें।' end)) where slug='tools';
update public.vastu_pages set sections=jsonb_set(sections,'{1,text}',to_jsonb(case when lang='en' then 'Our team will review your enquiry and follow up using your preferred contact details. Plans can be shared through a private invitation.' else 'हमारी टीम आपका अनुरोध देखकर पसंदीदा संपर्क माध्यम से उत्तर देगी। निजी निमंत्रण से योजना साझा कर सकते हैं।' end)) where slug='consultation';

update public.vastu_pages set description=case when lang='en' then 'Explore the layout of factories, warehouses and workshops through orientation and practical planning.' else 'कारखाने, गोदाम और कार्यशाला की दिशा और व्यावहारिक विन्यास समझें।' end,
sections=case when lang='en' then $json$[
 {"title":"Site and entrance","text":"Draw the site boundary, mark north, and distinguish visitor, staff and goods entrances. Record how deliveries and dispatch move through the property."},
 {"title":"Production and storage","text":"Map the sequence of receiving, work, inspection, packing and dispatch. Note separate storage and occupied work areas, and record existing service locations."},
 {"title":"Industrial checklist","text":"Record the location of each area and receive practical planning observations.","href":"/vastu/tools/checklist/"},
 {"title":"Room planning guide","text":"Explore entrance, storage, machinery and service-area considerations.","href":"/vastu/room-guide/"}
]$json$::jsonb else $json$[
 {"title":"परिसर और प्रवेश","text":"परिसर की सीमा बनाएं, उत्तर चिह्नित करें और आगंतुक, कर्मचारी तथा माल के मार्ग अलग दर्ज करें। माल आने और जाने का क्रम लिखें।"},
 {"title":"उत्पादन और भंडारण","text":"माल प्राप्ति, कार्य, निरीक्षण, पैकिंग और प्रेषण का क्रम बनाएं। भंडारण, कार्य क्षेत्र और मौजूदा सेवाओं की स्थिति लिखें।"},
 {"title":"औद्योगिक जाँच सूची","text":"हर क्षेत्र की दिशा और उपयोगी नियोजन बिंदु देखें।","href":"/vastu/tools/checklist/"},
 {"title":"कक्ष मार्गदर्शिका","text":"प्रवेश, भंडारण, मशीन और सेवा क्षेत्र के बिंदु समझें।","href":"/vastu/room-guide/"}
]$json$::jsonb end where slug='industrial';
update public.vastu_pages set description=case when lang='en' then 'Organize your office, shop or showroom around its orientation and daily activities.' else 'कार्यालय, दुकान या शोरूम की दिशा और दैनिक काम के अनुसार विन्यास समझें।' end,
sections=case when lang='en' then $json$[
 {"title":"Entrance and reception","text":"Mark the main entrance separately from shared building access. Trace the visitor route to reception, waiting and meeting areas."},
 {"title":"Work and meeting spaces","text":"Compare shared and quiet areas, desk placement, available daylight, storage and movement between workstations. Record existing constraints before rearranging movable furniture."},
 {"title":"Office checklist","text":"Review each space and its measured direction.","href":"/vastu/tools/checklist/"},
 {"title":"Room planning guide","text":"Explore practical considerations for workspaces and shops.","href":"/vastu/room-guide/"}
]$json$::jsonb else $json$[
 {"title":"प्रवेश और स्वागत","text":"मुख्य द्वार और साझा भवन प्रवेश अलग चिह्नित करें। आगंतुक के स्वागत, प्रतीक्षा और बैठक तक के मार्ग को देखें।"},
 {"title":"कार्य और बैठक क्षेत्र","text":"साझा और शांत क्षेत्र, मेज, उपलब्ध दिन का प्रकाश, भंडारण और कार्यस्थलों के बीच आवागमन देखें। चल फर्नीचर बदलने से पहले मौजूद सीमाएं समझें।"},
 {"title":"कार्यालय जाँच सूची","text":"हर स्थान और उसकी मापी दिशा का अवलोकन करें।","href":"/vastu/tools/checklist/"},
 {"title":"कक्ष नियोजन मार्गदर्शिका","text":"कार्यालय और दुकान के उपयोगी नियोजन बिंदु जानें।","href":"/vastu/room-guide/"}
]$json$::jsonb end where slug='office';

insert into public.vastu_pages(slug,lang,title,description,sections,status,review_method,reviewed_at,review_note)
select slug,lang,title,description,sections::jsonb,'published','owner_delegated_editorial',now(),'Owner-directed original editorial guide; classical chapter references cross-checked; practical prompts are observational.'
from (values
('learn-brihat-samhita','en','Brihat Samhita and Vastu','Understand Varahamihira’s historical building chapter.',
 '[{"title":"The building chapter","text":"Varahamihira describes building proportions, directional divisions and the Vastu Purusha in chapter 53 of N. Chidambaram Iyer’s English edition. The grid assigns parts of the plan to traditional deities."},{"title":"Room directions","text":"Verse 53.118 describes northeast worship and southeast cooking locations. Some Sanskrit editions number this passage 52.116. The text also describes other rooms in a historical building context."},{"title":"Reading a floor plan","text":"Mark true north, plot or unit boundaries and the midpoint before relating individual room centres to the directional diagram."}]'),
('learn-brihat-samhita','hi','बृहत्संहिता और वास्तु','वराहमिहिर के प्राचीन भवन अध्याय को समझें।',
 '[{"title":"भवन अध्याय","text":"एन. चिदंबरम अय्यर के अंग्रेजी संस्करण के अध्याय 53 में वराहमिहिर भवन अनुपात, दिशा भाग और वास्तु पुरुष का वर्णन करते हैं। मंडल में अलग भाग पारंपरिक देवताओं को समर्पित हैं।"},{"title":"कक्ष दिशाएं","text":"श्लोक 53.118 में उत्तर-पूर्व पूजा और दक्षिण-पूर्व रसोई का वर्णन है। कुछ संस्कृत संस्करण में यह 52.116 है। अन्य कक्ष भी ऐतिहासिक भवन संदर्भ में वर्णित हैं।"},{"title":"तल योजना पढ़ें","text":"दिशा मंडल से कक्ष के केंद्र की तुलना से पहले वास्तविक उत्तर, इकाई की सीमा और मध्य बिंदु चिह्नित करें।"}]'),
('learn-manasara','en','Manasara and the planning grid','Explore the ground-plan tradition and the Brahmasthan.',
 '[{"title":"Ground plans","text":"Chapter 7 of P. K. Acharya’s Manasara translation catalogues square planning grids of different sizes. Examples include an eight-by-eight and nine-by-nine arrangement, associated with different traditional uses."},{"title":"Brahmasthan","text":"The central allocation depends on the selected grid. A geometric centre is a useful starting point when sketching the plan. Mark existing walls, corridors and shared spaces to understand how the centre is currently used."},{"title":"Apply to your layout","text":"Choose one consistent property boundary and map the room centres. Use the direction finder to record bearings.","href":"/vastu/tools/direction/"}]'),
('learn-manasara','hi','मानसार और वास्तु मंडल','भूमि विन्यास और ब्रह्मस्थान की परंपरा जानें।',
 '[{"title":"भूमि विन्यास","text":"पी. के. आचार्य के मानसार अनुवाद के अध्याय 7 में विभिन्न आकार के वर्ग मंडल बताए हैं। आठ गुणा आठ और नौ गुणा नौ मंडल अलग पारंपरिक उपयोगों से जुड़े हैं।"},{"title":"ब्रह्मस्थान","text":"मध्य भाग चुने गए मंडल पर निर्भर है। तल योजना की शुरुआत ज्यामितीय केंद्र से करें। मौजूदा दीवारों, रास्तों और साझा स्थानों को चिह्नित करके मध्य भाग का उपयोग समझें।"},{"title":"अपने विन्यास में उपयोग","text":"एक निश्चित संपत्ति सीमा चुनें और कक्षों के केंद्र चिह्नित करें। दिशा उपकरण से कोण दर्ज करें।","href":"/vastu/tools/direction/"}]'),
('learn-agni-purana','en','Agni Purana and Vastu','Learn the historical context of chapter 106.',
 '[{"title":"Town and building arrangements","text":"Chapter 106 of the Agni Purana describes the ritual and spatial organization of a historical town and its buildings. N. Gangadharan’s English edition provides the chapter reference."},{"title":"Cooking and worship","text":"Verses 18–19 include southeast cooking and northeast worship placements within historical arrangements. These provide a second textual reference for the residential checklist."},{"title":"Explore your rooms","text":"Compare a measured room direction with the historical preference and review the practical checklist.","href":"/vastu/tools/checklist/"}]'),
('learn-agni-purana','hi','अग्निपुराण और वास्तु','अध्याय 106 का ऐतिहासिक संदर्भ समझें।',
 '[{"title":"नगर और भवन विन्यास","text":"अग्निपुराण के अध्याय 106 में ऐतिहासिक नगर और उसके भवनों का धार्मिक और स्थानिक विन्यास बताया गया है। एन. गंगाधरन का अंग्रेजी संस्करण अध्याय का संदर्भ देता है।"},{"title":"रसोई और पूजा","text":"श्लोक 18–19 में ऐतिहासिक विन्यास के अंतर्गत दक्षिण-पूर्व रसोई और उत्तर-पूर्व पूजा स्थान का वर्णन है। यह आवासीय जाँच का दूसरा ग्रंथ संदर्भ है।"},{"title":"अपने कक्ष देखें","text":"मापी गई दिशा की पारंपरिक प्राथमिकता से तुलना करें और व्यावहारिक जाँच पढ़ें।","href":"/vastu/tools/checklist/"}]')
) as guide(slug,lang,title,description,sections);

with advice(space_type,en,hi) as (values
 ('entrance','Identify the main entrance and measure from the centre of the property to the doorway. Keep the entry route easy to use and give frequently used items a defined place. Classical entrances vary by plan and doorway position.','मुख्य द्वार पहचानें और संपत्ति के केंद्र से द्वार की दिशा मापें। प्रवेश मार्ग सुविधाजनक रखें और रोज उपयोग की वस्तुओं का तय स्थान बनाएं। पारंपरिक द्वार विन्यास योजना के अनुसार बदलते हैं।'),
 ('kitchen','Traditional residential arrangements describe southeast cooking. Review the route between preparation, cooking and washing areas, available counter space, and storage of frequently used utensils.','पारंपरिक आवासीय विन्यास दक्षिण-पूर्व में रसोई बताते हैं। तैयारी, पकाने और धोने के क्षेत्रों का मार्ग, कार्य सतह और रोज उपयोग के बर्तनों का भंडारण देखें।'),
 ('worship','The historical texts describe northeast worship. Set aside an orderly, convenient space for daily worship, with a stable surface and room for sitting.','प्राचीन ग्रंथ उत्तर-पूर्व में पूजा स्थान बताते हैं। दैनिक पूजा के लिए व्यवस्थित और सुविधाजनक स्थान, स्थिर सतह और बैठने की जगह चुनें।'),
 ('bedroom','Record the bedroom location separately from the bed orientation. Compare privacy, access to belongings, window placement and ease of movement around the bed.','शयनकक्ष की स्थिति और पलंग की दिशा अलग दर्ज करें। निजता, सामान की उपलब्धता, खिड़की और पलंग के आसपास आवागमन देखें।'),
 ('living-room','Map the seating, window and entrance locations. Arrange movable seating around conversation and circulation, leaving a usable route between doorways.','बैठने का स्थान, खिड़की और प्रवेश चिह्नित करें। बातचीत और आवागमन के अनुसार चल बैठने का फर्नीचर रखें तथा द्वारों के बीच रास्ता खुला रखें।'),
 ('toilet','Record the washroom position and adjoining rooms. Note the existing layout, access, privacy and ease of routine cleaning.','शौचालय और उससे सटे कक्षों की दिशा लिखें। मौजूदा विन्यास, पहुंच, निजता और नियमित सफाई की सुविधा देखें।'),
 ('machinery','Map the existing equipment locations and sequence of operations, along with material receiving and dispatch. Record any constraints on the current layout.','मौजूदा मशीनों की दिशा, कार्य क्रम और माल प्राप्ति तथा प्रेषण चिह्नित करें। वर्तमान विन्यास की सीमाएं दर्ज करें।'),
 ('boiler','Record the existing service area and the routes used for routine inspection and maintenance. Include it in the site drawing with its current purpose.','मौजूदा सेवा क्षेत्र और निरीक्षण तथा रखरखाव के मार्ग दर्ज करें। परिसर की योजना में इसका वर्तमान उपयोग चिह्नित करें।'),
 ('generator','Mark the existing generator area, related service routes and its position relative to occupied work areas. Keep a record of the current arrangement.','मौजूदा जनरेटर क्षेत्र, सेवा मार्ग और कार्य क्षेत्रों के सापेक्ष उसकी स्थिति दर्ज करें। वर्तमान व्यवस्था का विवरण रखें।'),
 ('storage','List what is stored, how often it is accessed, and the route from storage to its point of use. Organize movable everyday items by frequency of use. Historical grain storage references belong to their original building context.','भंडारित वस्तुएं, उपयोग की आवृत्ति और उपयोग स्थल तक का मार्ग लिखें। रोज उपयोग की चल वस्तुएं उपयोग के क्रम में व्यवस्थित करें। पुराने अनाज भंडारण के संदर्भ अपने ऐतिहासिक भवन संदर्भ से जुड़े हैं।'),
 ('reception','Trace the route from the entrance to the reception desk and waiting area. Consider visibility, seating and a clear route to meeting spaces.','प्रवेश से स्वागत मेज और प्रतीक्षा क्षेत्र तक मार्ग देखें। दृश्यता, बैठने की जगह और बैठक कक्ष तक सुविधाजनक मार्ग पर ध्यान दें।'),
 ('meeting-room','Mark the room, doorway and table orientation. Compare seating needs, the location of screens or boards and circulation around the table.','कक्ष, द्वार और मेज की दिशा दर्ज करें। बैठने की जरूरत, स्क्रीन या बोर्ड की स्थिति और मेज के आसपास आवागमन देखें।')
), localized as (
 select l.lang,jsonb_agg(jsonb_build_object('space_type',a.space_type,'title',case when l.lang='en' then s.label_en else s.label_hi end,'text',case when l.lang='en' then a.en else a.hi end) order by a.space_type) sections
 from advice a join public.vastu_space_types s on s.slug=a.space_type cross join (values('en'),('hi')) l(lang) group by l.lang
)
insert into public.vastu_pages(slug,lang,title,description,sections,status,review_method,reviewed_at,review_note)
select 'room-guide',lang,case when lang='en' then 'Room-by-room Vastu guide' else 'हर कक्ष का वास्तु मार्गदर्शन' end,
 case when lang='en' then 'Review room directions, daily use and practical layout considerations for your property.' else 'अपनी संपत्ति के कक्षों की दिशा, दैनिक उपयोग और व्यावहारिक विन्यास के बिंदु समझें।' end,
 sections,'published','owner_delegated_editorial',now(),'Original bilingual practical observation prompts; classical claims limited to historical cooking and worship references.' from localized;
