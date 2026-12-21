-- Generated from approved Vastu content-reference-2026 bilingual drafts.
-- Directional preferences remain catalog-owned; unverified directions, alternatives and avoid lists stay empty.
alter table public.vastu_area_catalog
  add column detail_en jsonb not null default '{"reason":"","observation":"","mistake":"","faq_question":"","faq_answer":""}'::jsonb
    check (jsonb_typeof(detail_en)='object' and detail_en ?& array['reason','observation','mistake','faq_question','faq_answer']
      and jsonb_typeof(detail_en->'reason')='string' and jsonb_typeof(detail_en->'observation')='string'
      and jsonb_typeof(detail_en->'mistake')='string' and jsonb_typeof(detail_en->'faq_question')='string' and jsonb_typeof(detail_en->'faq_answer')='string'),
  add column detail_hi jsonb not null default '{"reason":"","observation":"","mistake":"","faq_question":"","faq_answer":""}'::jsonb
    check (jsonb_typeof(detail_hi)='object' and detail_hi ?& array['reason','observation','mistake','faq_question','faq_answer']
      and jsonb_typeof(detail_hi->'reason')='string' and jsonb_typeof(detail_hi->'observation')='string'
      and jsonb_typeof(detail_hi->'mistake')='string' and jsonb_typeof(detail_hi->'faq_question')='string' and jsonb_typeof(detail_hi->'faq_answer')='string'),
  add column alternatives text[] not null default '{}' check (alternatives <@ array['N','NE','E','SE','S','SW','W','NW']::text[]),
  add column avoid_directions text[] not null default '{}' check (avoid_directions <@ array['N','NE','E','SE','S','SW','W','NW']::text[]),
  add constraint vastu_area_direction_evidence_gate check (status='VERIFIED' or (cardinality(alternatives)=0 and cardinality(avoid_directions)=0)),
  add constraint vastu_area_direction_sets_disjoint check (not (directions && alternatives) and not (directions && avoid_directions) and not (alternatives && avoid_directions));

with new_spaces as (
  select * from jsonb_to_recordset($content$[
  {
    "property_type": "industrial",
    "space_type": "production",
    "label_en": "Production area",
    "label_hi": "उत्पादन क्षेत्र",
    "guidance_en": "Map activities in the order the product moves through the plant.",
    "guidance_hi": "उत्पाद संयंत्र में जिस क्रम से आगे बढ़ता है, उसी क्रम में गतिविधियाँ दिखाएँ।",
    "remedy_en": "Keep stage labels and current work-sequence documentation aligned with the approved arrangement.",
    "remedy_hi": "चरणों के नाम और कार्य क्रम का विवरण स्वीकृत व्यवस्था के अनुसार अद्यतन रखें।",
    "detail_en": {
      "reason": "Separate production stages explain how the functional areas relate to one another.",
      "observation": "Trace each process footprint, inspection points, work-in-progress locations and the established handover routes.",
      "mistake": "Assigning one location marker to a production line that spans an entire building.",
      "faq_question": "How do I label a hall with multiple product lines?",
      "faq_answer": "Outline and name each relevant line or activity."
    },
    "detail_hi": {
      "reason": "उत्पादन के अलग चरणों से कार्य क्षेत्रों का आपसी संबंध समझ आता है।",
      "observation": "हर प्रक्रिया की सीमा, निरीक्षण बिंदु, प्रक्रियाधीन माल के स्थान और वर्तमान हस्तांतरण मार्ग दिखाएँ।",
      "mistake": "पूरे भवन में फैली उत्पादन लाइन को एक ही स्थान चिह्न देना।",
      "faq_question": "कई उत्पादन लाइन वाले हॉल को कैसे नाम दें?",
      "faq_answer": "हर संबंधित लाइन या गतिविधि की सीमा और नाम अलग लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "utilities",
    "label_en": "General utilities",
    "label_hi": "अन्य उपयोगिताएँ",
    "guidance_en": "Record each installed service by its own function.",
    "guidance_hi": "स्थापित प्रत्येक सेवा को उसके अपने उपयोग के अनुसार दर्ज करें।",
    "remedy_en": "Create an index linking each service label to the correct current drawing.",
    "remedy_hi": "ऐसी सूची रखें जो हर सेवा के नाम को उसके वर्तमान सही चित्र से जोड़े।",
    "detail_en": {
      "reason": "A site's water, electrical, compressed-air and other services support different equipment and activities.",
      "observation": "Use the approved service layout to identify the specific utility rooms, equipment locations and recorded service corridors.",
      "mistake": "Grouping every service under a single room marker when equipment is distributed around the site.",
      "faq_question": "Can I mark utilities outside the main block?",
      "faq_answer": "Yes. Use the overall site drawing for those existing installations."
    },
    "detail_hi": {
      "reason": "जल, बिजली, संपीड़ित वायु और अन्य सुविधाएँ अलग उपकरणों और गतिविधियों को सहारा देती हैं।",
      "observation": "स्वीकृत सेवा चित्र से अलग उपयोगिता कक्ष, उपकरण के स्थान और दर्ज सेवा गलियारे पहचानें।",
      "mistake": "पूरे स्थल पर फैले उपकरणों को एक ही सेवा कक्ष का चिह्न देना।",
      "faq_question": "मुख्य भवन के बाहर की उपयोगिताएँ दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। ऐसी स्थापित सुविधाओं के लिए पूरी स्थल योजना लें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "expansion",
    "label_en": "Expansion reserve",
    "label_hi": "विस्तार क्षेत्र",
    "guidance_en": "Distinguish a proposed extension from current property use.",
    "guidance_hi": "प्रस्तावित विस्तार और वर्तमान उपयोग वाले क्षेत्र को अलग रखें।",
    "remedy_en": "Keep an updated copy of the planning sketch with the date of each proposal.",
    "remedy_hi": "हर प्रस्ताव की तारीख के साथ नियोजन चित्र की अद्यतन प्रति रखें।",
    "detail_en": {
      "reason": "A future area can be considered in relation to the existing footprint and the way it is used.",
      "observation": "Mark the available site outline, existing buildings, known site constraints and the proposed footprint on a separate layer.",
      "mistake": "Recording a future warehouse as an existing building.",
      "faq_question": "How can I compare two proposed locations?",
      "faq_answer": "Give each its own clearly labelled draft plan with the same north reference."
    },
    "detail_hi": {
      "reason": "भविष्य के क्षेत्र को मौजूदा भवन और उसके उपयोग के संदर्भ में समझा जा सकता है।",
      "observation": "उपलब्ध स्थल सीमा, मौजूदा भवन, ज्ञात स्थल सीमाएँ और प्रस्तावित ढाँचा अलग परत पर दिखाएँ।",
      "mistake": "भविष्य के गोदाम को मौजूदा भवन के रूप में दर्ज करना।",
      "faq_question": "दो प्रस्तावित जगहों की तुलना कैसे करें?",
      "faq_answer": "एक ही उत्तर संदर्भ वाले दो स्पष्ट नामांकित प्रारूप बनाएँ।"
    }
  }
]$content$::jsonb)
    as t(space_type text,label_en text,label_hi text)
)
insert into public.vastu_space_types(slug,label_en,label_hi,safety_sensitive)
select space_type,label_en,label_hi,true from new_spaces;

with new_areas as (
  select * from jsonb_to_recordset($content$[
  {
    "property_type": "industrial",
    "space_type": "production",
    "label_en": "Production area",
    "label_hi": "उत्पादन क्षेत्र",
    "guidance_en": "Map activities in the order the product moves through the plant.",
    "guidance_hi": "उत्पाद संयंत्र में जिस क्रम से आगे बढ़ता है, उसी क्रम में गतिविधियाँ दिखाएँ।",
    "remedy_en": "Keep stage labels and current work-sequence documentation aligned with the approved arrangement.",
    "remedy_hi": "चरणों के नाम और कार्य क्रम का विवरण स्वीकृत व्यवस्था के अनुसार अद्यतन रखें।",
    "detail_en": {
      "reason": "Separate production stages explain how the functional areas relate to one another.",
      "observation": "Trace each process footprint, inspection points, work-in-progress locations and the established handover routes.",
      "mistake": "Assigning one location marker to a production line that spans an entire building.",
      "faq_question": "How do I label a hall with multiple product lines?",
      "faq_answer": "Outline and name each relevant line or activity."
    },
    "detail_hi": {
      "reason": "उत्पादन के अलग चरणों से कार्य क्षेत्रों का आपसी संबंध समझ आता है।",
      "observation": "हर प्रक्रिया की सीमा, निरीक्षण बिंदु, प्रक्रियाधीन माल के स्थान और वर्तमान हस्तांतरण मार्ग दिखाएँ।",
      "mistake": "पूरे भवन में फैली उत्पादन लाइन को एक ही स्थान चिह्न देना।",
      "faq_question": "कई उत्पादन लाइन वाले हॉल को कैसे नाम दें?",
      "faq_answer": "हर संबंधित लाइन या गतिविधि की सीमा और नाम अलग लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "utilities",
    "label_en": "General utilities",
    "label_hi": "अन्य उपयोगिताएँ",
    "guidance_en": "Record each installed service by its own function.",
    "guidance_hi": "स्थापित प्रत्येक सेवा को उसके अपने उपयोग के अनुसार दर्ज करें।",
    "remedy_en": "Create an index linking each service label to the correct current drawing.",
    "remedy_hi": "ऐसी सूची रखें जो हर सेवा के नाम को उसके वर्तमान सही चित्र से जोड़े।",
    "detail_en": {
      "reason": "A site's water, electrical, compressed-air and other services support different equipment and activities.",
      "observation": "Use the approved service layout to identify the specific utility rooms, equipment locations and recorded service corridors.",
      "mistake": "Grouping every service under a single room marker when equipment is distributed around the site.",
      "faq_question": "Can I mark utilities outside the main block?",
      "faq_answer": "Yes. Use the overall site drawing for those existing installations."
    },
    "detail_hi": {
      "reason": "जल, बिजली, संपीड़ित वायु और अन्य सुविधाएँ अलग उपकरणों और गतिविधियों को सहारा देती हैं।",
      "observation": "स्वीकृत सेवा चित्र से अलग उपयोगिता कक्ष, उपकरण के स्थान और दर्ज सेवा गलियारे पहचानें।",
      "mistake": "पूरे स्थल पर फैले उपकरणों को एक ही सेवा कक्ष का चिह्न देना।",
      "faq_question": "मुख्य भवन के बाहर की उपयोगिताएँ दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। ऐसी स्थापित सुविधाओं के लिए पूरी स्थल योजना लें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "expansion",
    "label_en": "Expansion reserve",
    "label_hi": "विस्तार क्षेत्र",
    "guidance_en": "Distinguish a proposed extension from current property use.",
    "guidance_hi": "प्रस्तावित विस्तार और वर्तमान उपयोग वाले क्षेत्र को अलग रखें।",
    "remedy_en": "Keep an updated copy of the planning sketch with the date of each proposal.",
    "remedy_hi": "हर प्रस्ताव की तारीख के साथ नियोजन चित्र की अद्यतन प्रति रखें।",
    "detail_en": {
      "reason": "A future area can be considered in relation to the existing footprint and the way it is used.",
      "observation": "Mark the available site outline, existing buildings, known site constraints and the proposed footprint on a separate layer.",
      "mistake": "Recording a future warehouse as an existing building.",
      "faq_question": "How can I compare two proposed locations?",
      "faq_answer": "Give each its own clearly labelled draft plan with the same north reference."
    },
    "detail_hi": {
      "reason": "भविष्य के क्षेत्र को मौजूदा भवन और उसके उपयोग के संदर्भ में समझा जा सकता है।",
      "observation": "उपलब्ध स्थल सीमा, मौजूदा भवन, ज्ञात स्थल सीमाएँ और प्रस्तावित ढाँचा अलग परत पर दिखाएँ।",
      "mistake": "भविष्य के गोदाम को मौजूदा भवन के रूप में दर्ज करना।",
      "faq_question": "दो प्रस्तावित जगहों की तुलना कैसे करें?",
      "faq_answer": "एक ही उत्तर संदर्भ वाले दो स्पष्ट नामांकित प्रारूप बनाएँ।"
    }
  }
]$content$::jsonb)
    as t(property_type text,space_type text,label_en text,label_hi text,guidance_en text,guidance_hi text,remedy_en text,remedy_hi text,detail_en jsonb,detail_hi jsonb)
)
insert into public.vastu_area_catalog(property_type,space_type,label_en,label_hi,scopes,sort_order,status,school,directions,guidance_en,guidance_hi,remedy_en,remedy_hi,detail_en,detail_hi,source_refs)
select property_type,space_type,label_en,label_hi,array['site','building','unit'],
  case space_type when 'production' then 16 when 'utilities' then 17 else 18 end,
  'UNSOURCED','No independently established directional rule','{}'::text[],guidance_en,guidance_hi,remedy_en,remedy_hi,detail_en,detail_hi,
  case space_type
    when 'production' then '[{"title":"Chakrabarti 1998, pp.120–125; Joseph 2020, pp.54–56; heavy plant convention not general production placement"}]'::jsonb
    when 'utilities' then '[{"title":"Chakrabarti 1998; Joseph 2020; Otter 2016; no general utility directional rule"}]'::jsonb
    else '[{"title":"Chakrabarti 1998, pp.123–125; Joseph 2020; expansion case concerns workflow, not a universal direction"}]'::jsonb
  end from new_areas;

with approved_areas as (
  select * from jsonb_to_recordset($content$[
  {
    "property_type": "residential",
    "space_type": "entrance",
    "label_en": "Main entrance",
    "label_hi": "मुख्य प्रवेश द्वार",
    "guidance_en": "Give the main door a clear approach and enough room to open fully.",
    "guidance_hi": "मुख्य दरवाज़े तक आने का रास्ता और उसके पूरी तरह खुलने की जगह बनाए रखें।",
    "remedy_en": "Place the doormat and shoe rack beside the opening, leaving the door swing clear. Make good use of the existing entry light.",
    "remedy_hi": "पायदान और जूते की अलमारी दरवाज़े के खुलने की जगह से हटाकर रखें। प्रवेश पर मौजूद रोशनी का उचित उपयोग करें।",
    "detail_en": {
      "reason": "The entrance connects the home with the outside and defines the first part of the route through the dwelling.",
      "observation": "On your plan, mark the centre of the unit doorway, add an arrow for the direction it faces outward, and mark the shared building gate separately.",
      "mistake": "Treating the building gate as the entrance to an individual apartment.",
      "faq_question": "How do I record an entrance in a flat?",
      "faq_answer": "Use the doorway into your own flat for that plan; add the common gate only when reviewing the wider building."
    },
    "detail_hi": {
      "reason": "प्रवेश घर को बाहर की दुनिया से जोड़ता है और भीतर आने का पहला मार्ग तय करता है।",
      "observation": "नक्शे पर फ्लैट के दरवाज़े का मध्य बिंदु और बाहर की ओर उसके मुख का तीर लगाएँ। भवन का साझा मुख्य द्वार अलग चिह्नित करें।",
      "mistake": "पूरे भवन के मुख्य द्वार को अपने फ्लैट का प्रवेश मान लेना।",
      "faq_question": "फ्लैट का प्रवेश कैसे दर्ज करें?",
      "faq_answer": "अपने फ्लैट की योजना में उसी का प्रवेश लें। पूरे भवन की समीक्षा में साझा द्वार भी अलग दर्ज करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "living-room",
    "label_en": "Living room",
    "label_hi": "बैठक",
    "guidance_en": "Arrange the living room around comfortable seating, conversation and clear passage to adjoining rooms.",
    "guidance_hi": "बैठक में सहज बैठने, बातचीत करने और पास के कक्षों तक जाने की जगह रखें।",
    "remedy_en": "Turn freely movable chairs inward for conversation and shift light side tables away from the main route.",
    "remedy_hi": "चल कुर्सियों को बातचीत की ओर घुमा सकते हैं और हल्की मेज़ें मुख्य रास्ते से अलग रख सकते हैं।",
    "detail_en": {
      "reason": "This shared area connects everyday activities, so an awkward furniture arrangement can interfere with the way the family uses the home.",
      "observation": "Draw the sofa, chairs and windows, then trace the path from the entrance through the seating area to the next doorway.",
      "mistake": "Choosing a furniture arrangement without checking whether a window or another room remains accessible.",
      "faq_question": "What if the living and dining spaces are connected?",
      "faq_answer": "Mark the seating cluster and the dining table as two activity areas within the shared room."
    },
    "detail_hi": {
      "reason": "यह साझा स्थान परिवार की रोज़मर्रा की कई गतिविधियों को जोड़ता है। फर्नीचर की व्यवस्था उसके वास्तविक उपयोग के अनुसार होनी चाहिए।",
      "observation": "योजना में सोफ़ा, कुर्सियाँ और खिड़कियाँ बनाएँ। प्रवेश से बैठक होते हुए दूसरे द्वार तक आने-जाने का मार्ग चिह्नित करें।",
      "mistake": "फर्नीचर रखने से पहले खिड़की और दूसरे कक्ष तक पहुँचने की जगह न देखना।",
      "faq_question": "बैठक और भोजन क्षेत्र जुड़े हों तो?",
      "faq_answer": "साझा कक्ष में बैठने के समूह और भोजन की मेज़ को दो अलग गतिविधि क्षेत्र मानकर दर्ज करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "kitchen",
    "label_en": "Kitchen",
    "label_hi": "रसोई",
    "guidance_en": "Southeast is the traditional preference for the kitchen. If the kitchen is already elsewhere, make its existing workspace easy to use.",
    "guidance_hi": "पारंपरिक रूप से रसोई के लिए दक्षिण-पूर्व को प्राथमिकता दी जाती है। रसोई किसी दूसरी ओर बनी हुई है तो वहाँ काम करने की व्यवस्था सुविधाजनक बनाएँ।",
    "remedy_en": "Give everyday utensils a convenient drawer or freestanding rack and clear a usable preparation surface. Leave gas, electrical and water connections as installed.",
    "remedy_hi": "रोज़ के बर्तन सुविधाजनक दराज़ या चल रैक में रखें और तैयारी की सतह खाली रखें। गैस, बिजली और पानी के स्थापित कनेक्शन यथास्थान रखें।",
    "detail_en": {
      "reason": "Traditional planning associates the southeast with cooking and fire-related household activities.",
      "observation": "Mark the kitchen outline, stove, sink, food-preparation surface and existing window or exhaust point. Record the kitchen's position and the stove's facing separately.",
      "mistake": "Using the direction the cook faces as the direction in which the entire kitchen lies.",
      "faq_question": "Does my kitchen have to move if it is outside the southeast?",
      "faq_answer": "You can continue using it where it is. Review the current preparation, storage and access arrangements before considering any changes."
    },
    "detail_hi": {
      "reason": "पारंपरिक नियोजन में दक्षिण-पूर्व को भोजन पकाने और अग्नि से जुड़े घरेलू कार्यों से जोड़ा जाता है।",
      "observation": "नक्शे में रसोई की सीमा, चूल्हा, सिंक, खाना तैयार करने की सतह और मौजूद खिड़की या निकास चिह्नित करें। पूरी रसोई की स्थिति और चूल्हे का मुख अलग दर्ज करें।",
      "mistake": "खाना बनाते समय मुख की दिशा को पूरी रसोई की दिशा समझ लेना।",
      "faq_question": "रसोई दक्षिण-पूर्व में नहीं है तो क्या उसे हटाना पड़ेगा?",
      "faq_answer": "मौजूदा रसोई का उपयोग जारी रख सकते हैं। बदलाव सोचने से पहले तैयारी, भंडारण और पहुंच की वर्तमान व्यवस्था देखें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "dining",
    "label_en": "Dining area",
    "label_hi": "भोजन कक्ष",
    "guidance_en": "Keep the dining area convenient to the kitchen and comfortable for those seated around the table.",
    "guidance_hi": "भोजन की जगह रसोई से आने-जाने और मेज़ के आसपास बैठने के लिए सुविधाजनक रखें।",
    "remedy_en": "If the table is movable, adjust its placement or chair arrangement to free the busiest route.",
    "remedy_hi": "मेज़ या कुर्सियाँ चल हों तो उनकी जगह में छोटा बदलाव करके व्यस्त मार्ग खुला रख सकते हैं।",
    "detail_en": {
      "reason": "A dining arrangement works through the relationship between serving, sitting and clearing the table.",
      "observation": "Outline the table and its occupied chairs on the plan. Trace the serving route from the kitchen and the path behind the chairs.",
      "mistake": "Measuring the table alone and forgetting the space required when people are seated.",
      "faq_question": "Can I use a dining nook inside another room?",
      "faq_answer": "Yes. Identify the table and its surrounding area within the larger room when reviewing the layout."
    },
    "detail_hi": {
      "reason": "भोजन क्षेत्र की उपयोगिता परोसने, बैठने और खाने के बाद मेज़ साफ करने के क्रम से जुड़ी है।",
      "observation": "योजना में मेज़ और उपयोग के समय कुर्सियों की जगह बनाएँ। रसोई से परोसने का मार्ग और कुर्सियों के पीछे की जगह चिह्नित करें।",
      "mistake": "सिर्फ़ मेज़ का आकार देखकर, बैठी हुई कुर्सियों के लिए जरूरी जगह न देखना।",
      "faq_question": "क्या किसी दूसरे कक्ष में भोजन का छोटा क्षेत्र रख सकते हैं?",
      "faq_answer": "हाँ। बड़े कक्ष में मेज़ और उसके आसपास की भोजन वाली जगह अलग पहचानें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "bedroom",
    "label_en": "Master bedroom",
    "label_hi": "मुख्य शयनकक्ष",
    "guidance_en": "Give the main bedroom enough privacy and convenient access around the bed and wardrobe.",
    "guidance_hi": "मुख्य शयनकक्ष में निजता, पलंग के आसपास चलने की जगह और अलमारी तक सरल पहुँच रखें।",
    "remedy_en": "Move light bedside items out of the walking space and place a freestanding lamp where it suits your evening routine.",
    "remedy_hi": "पलंग के आसपास की हल्की वस्तुएँ चलने के रास्ते से हटाएँ और शाम के उपयोग के अनुसार चल लैम्प रख सकते हैं।",
    "detail_en": {
      "reason": "Sleeping, dressing and keeping personal belongings serve different needs within the same room.",
      "observation": "Mark the room centre, head of the bed, doors and window. Draw the route to the wardrobe with its doors open.",
      "mistake": "Recording the bed's head direction as the location of the bedroom.",
      "faq_question": "Should I record the bed or room centre?",
      "faq_answer": "Record both when relevant. The room centre describes its location; the head of the bed describes the furniture orientation."
    },
    "detail_hi": {
      "reason": "सोने, कपड़े बदलने तथा निजी सामान रखने की जरूरतें एक ही कक्ष में अलग-अलग कार्य हैं।",
      "observation": "कक्ष का मध्य, पलंग का सिरहाना, द्वार और खिड़की चिह्नित करें। अलमारी के दरवाज़े खुले होने पर भी आने-जाने की जगह देखें।",
      "mistake": "सिरहाने की दिशा को शयनकक्ष की स्थिति मान लेना।",
      "faq_question": "पलंग की दिशा दर्ज करें या कक्ष का मध्य?",
      "faq_answer": "जरूरत हो तो दोनों दर्ज करें। कक्ष का मध्य उसका स्थान बताता है, सिरहाना फर्नीचर की दिशा।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "child-bedroom",
    "label_en": "Children's bedroom",
    "label_hi": "बच्चों का शयनकक्ष",
    "guidance_en": "Make room for sleep, study and play while keeping frequently used items accessible.",
    "guidance_hi": "सोने, पढ़ने और खेलने की अलग जगह रखें तथा रोज़ इस्तेमाल की चीज़ें आसानी से मिलने दें।",
    "remedy_en": "Use reachable storage for popular books and toys. Set aside a small washable mat for play if there is room.",
    "remedy_hi": "पसंदीदा पुस्तकें और खिलौने पहुँच में रखें। पर्याप्त जगह होने पर खेलने के लिए छोटा धुलने योग्य मैट रख सकते हैं।",
    "detail_en": {
      "reason": "A child's room often has several activities, and each benefits from a recognizable place.",
      "observation": "Draw the bed, desk, play corner, toy bins and book storage; indicate which parts the child uses most often.",
      "mistake": "Planning only the bed and overlooking the everyday study and play arrangement.",
      "faq_question": "What if two children share a room?",
      "faq_answer": "Mark the separate beds and belongings, then note the spaces they share."
    },
    "detail_hi": {
      "reason": "बच्चों का कक्ष कई गतिविधियों के काम आता है। हर गतिविधि का अपना पहचाना हुआ स्थान उपयोग को सरल बनाता है।",
      "observation": "पलंग, मेज़, खेलने का कोना, खिलौनों और पुस्तक रखने की जगह का रेखाचित्र बनाएँ। बच्चे के सबसे ज्यादा उपयोग वाले भाग भी दर्ज करें।",
      "mistake": "केवल पलंग की व्यवस्था करना और पढ़ाई व खेलने की रोज़ की जरूरत भूल जाना।",
      "faq_question": "दो बच्चे एक कक्ष में रहते हों तो?",
      "faq_answer": "अलग पलंग और निजी सामान के साथ दोनों के साझा उपयोग की जगह भी दर्ज करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "guest-room",
    "label_en": "Guest bedroom",
    "label_hi": "अतिथि कक्ष",
    "guidance_en": "Make the guest room simple to enter and comfortable for temporary stays.",
    "guidance_hi": "अतिथि कक्ष में प्रवेश सहज और कुछ दिनों के ठहरने की व्यवस्था आरामदायक रखें।",
    "remedy_en": "Provide a movable luggage stand or clear one shelf for visitors. Keep the room's existing door accessible.",
    "remedy_hi": "अतिथि के लिए चल सामान-स्टैंड रख सकते हैं या एक शेल्फ खाली कर सकते हैं। मौजूदा द्वार का रास्ता खुला रखें।",
    "detail_en": {
      "reason": "A visitor uses unfamiliar spaces and needs a straightforward place for belongings.",
      "observation": "Mark the doorway, bed, room for luggage and the route to the washroom.",
      "mistake": "Using all spare space for household storage, leaving no room for a visitor's belongings.",
      "faq_question": "Can a study double as a guest room?",
      "faq_answer": "Yes. Note both uses on the plan and arrange the movable furniture for the activity taking place."
    },
    "detail_hi": {
      "reason": "मेहमान घर की व्यवस्था से परिचित नहीं होते। उन्हें अपना सामान रखने की स्पष्ट जगह चाहिए।",
      "observation": "द्वार, पलंग, सामान रखने की जगह और शौचालय तक जाने का मार्ग योजना में चिह्नित करें।",
      "mistake": "सारी अतिरिक्त जगह घरेलू भंडारण से भरकर अतिथि के सामान के लिए स्थान न छोड़ना।",
      "faq_question": "अध्ययन कक्ष को अतिथि कक्ष की तरह भी उपयोग कर सकते हैं?",
      "faq_answer": "हाँ। दोनों उपयोग दर्ज करें और चल फर्नीचर को उस समय की गतिविधि के अनुसार व्यवस्थित करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "worship",
    "label_en": "Worship space",
    "label_hi": "पूजा स्थान",
    "guidance_en": "Northeast is the traditional preference for a home worship space. You can also maintain the worship arrangement you already use.",
    "guidance_hi": "पारंपरिक रूप से घर के पूजा स्थान के लिए उत्तर-पूर्व को प्राथमिकता दी जाती है। अपनी मौजूदा पूजा व्यवस्था भी बनाए रख सकते हैं।",
    "remedy_en": "A freestanding prayer shelf may be arranged toward the northeast when space and household needs permit. Keep devotional items orderly and avoid blocking everyday movement.",
    "remedy_hi": "सुविधा और जगह होने पर चल पूजा शेल्फ को उत्तर-पूर्व की ओर रख सकते हैं। पूजा का सामान व्यवस्थित रखें और रोज़ का आवागमन खुला रखें।",
    "detail_en": {
      "reason": "In traditional planning, the northeast has an association with household worship and devotional activity.",
      "observation": "Mark the actual altar or prayer shelf, a place to sit or stand, and any other activity sharing the room.",
      "mistake": "Treating the entire shared room as a dedicated prayer area when only a small part of it is used for worship.",
      "faq_question": "Is a separate worship room necessary?",
      "faq_answer": "A dedicated shelf or suitable part of a shared room can serve the household's regular prayer practice."
    },
    "detail_hi": {
      "reason": "पारंपरिक नियोजन में उत्तर-पूर्व का संबंध घरेलू उपासना और भक्ति के कार्यों से है।",
      "observation": "वास्तविक पूजास्थल या शेल्फ, पूजा के समय बैठने या खड़े होने की जगह और उसी कक्ष में होने वाले अन्य काम चिह्नित करें।",
      "mistake": "साझा कक्ष में पूजा के लिए एक छोटा भाग होने पर भी पूरे कक्ष को पूजा कक्ष मानना।",
      "faq_question": "क्या अलग पूजा कक्ष होना आवश्यक है?",
      "faq_answer": "नियमित घरेलू पूजा के लिए निश्चित शेल्फ या साझा कक्ष का उपयुक्त भाग इस्तेमाल कर सकते हैं।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "study",
    "label_en": "Study",
    "label_hi": "अध्ययन कक्ष",
    "guidance_en": "Set up the study where reading and writing can take place with usable light and convenient access to books.",
    "guidance_hi": "अध्ययन स्थान में पढ़ने-लिखने के लिए उपयोगी प्रकाश और पुस्तकों तक सरल पहुँच की व्यवस्था रखें।",
    "remedy_en": "Adjust a movable reading lamp or desk accessory to reduce glare. Keep regularly used books near the desk.",
    "remedy_hi": "चल अध्ययन लैम्प या मेज़ की छोटी वस्तुएँ समायोजित करके आँखों पर सीधे पड़ने वाला प्रकाश कम कर सकते हैं। रोज़ की पुस्तकें मेज़ के पास रखें।",
    "detail_en": {
      "reason": "A study brings together a work surface, a place to sit and material that supports concentration.",
      "observation": "Mark the desk and its facing, window and lamp positions, and the bookcase. Notice whether light reflects from the work surface.",
      "mistake": "Marking the desk direction without recording the actual study location.",
      "faq_question": "Can a study corner be assessed within a bedroom?",
      "faq_answer": "Yes. Mark the desk position and the bedroom boundary separately to distinguish the two uses."
    },
    "detail_hi": {
      "reason": "अध्ययन में काम की सतह, बैठने की जगह और पढ़ाई की सामग्री एक साथ उपयोग होती हैं।",
      "observation": "मेज़ और उसके मुख, खिड़की, लैम्प और पुस्तक-अलमारी की स्थिति दर्ज करें। देखें कि काम की सतह पर तेज़ प्रकाश का प्रतिबिंब तो नहीं पड़ता।",
      "mistake": "वास्तविक अध्ययन स्थान की जगह सिर्फ़ मेज़ की दिशा लिखना।",
      "faq_question": "शयनकक्ष का अध्ययन कोना भी दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। मेज़ की स्थिति और शयनकक्ष की सीमा अलग चिह्नित करें ताकि दोनों उपयोग पहचाने जा सकें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "storage",
    "label_en": "Store",
    "label_hi": "भंडार कक्ष",
    "guidance_en": "Identify the type of stored material and arrange frequently used belongings for convenient retrieval.",
    "guidance_hi": "रखी जाने वाली वस्तुओं का प्रकार पहचानें और रोज़ उपयोग का सामान आसानी से मिलने वाली जगह पर रखें।",
    "remedy_en": "Give each group a label and use accessible shelves for frequently used, lightweight objects. Maintain the existing storage capacity.",
    "remedy_hi": "समूहों को लेबल लगाएँ और रोज़ के हल्के सामान पहुँच वाली शेल्फ पर रखें। वर्तमान भंडारण क्षमता का ध्यान रखें।",
    "detail_en": {
      "reason": "Food, utensils and bulky household supplies have different storage requirements.",
      "observation": "Mark shelves, door access and storage groups. Note which shelves contain everyday items and which contain occasional-use belongings.",
      "mistake": "Assigning one type of guidance to every kind of material kept in a store.",
      "faq_question": "Can I mark more than one store?",
      "faq_answer": "Yes. Record a food cupboard and a separate supplies store as their own areas where possible."
    },
    "detail_hi": {
      "reason": "खाने की सामग्री, बर्तन और बड़े घरेलू सामान की भंडारण जरूरतें अलग-अलग होती हैं।",
      "observation": "अलमारियाँ, द्वार तक पहुँच और सामान के समूह योजना में चिह्नित करें। रोज़ और कभी-कभी इस्तेमाल होने वाली सामग्री के स्थान अलग देखें।",
      "mistake": "भंडार में रखी सभी प्रकार की सामग्री पर एक ही मार्गदर्शन लागू करना।",
      "faq_question": "एक से अधिक भंडार दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। भोजन का भंडार और घरेलू आपूर्ति का अलग कक्ष हो तो दोनों के क्षेत्र अलग चिह्नित करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "toilet",
    "label_en": "Washroom",
    "label_hi": "स्नानघर और शौचालय",
    "guidance_en": "Keep bathing, toilet and washing functions distinguishable and convenient within the existing washroom.",
    "guidance_hi": "मौजूदा स्नानघर में स्नान, शौचालय और हाथ-मुँह धोने के स्थान अलग पहचानें और सुविधाजनक रखें।",
    "remedy_en": "Place toiletries in neat movable storage and keep the route to existing fixtures clear. Retain current plumbing and installations.",
    "remedy_hi": "प्रसाधन सामग्री को चल भंडारण में व्यवस्थित रखें और मौजूदा फिटिंग तक पहुँच खुली रखें। वर्तमान पाइप और फिटिंग यथास्थान रखें।",
    "detail_en": {
      "reason": "These activities can share a room while retaining separate fixtures and circulation needs.",
      "observation": "Mark the WC, sink, shower, doorway and existing window or ventilation point. Note which area is used for bathing.",
      "mistake": "Treating a bathing area, a separate WC and a combined washroom as identical layouts.",
      "faq_question": "How should I mark an attached washroom?",
      "faq_answer": "Draw the washroom boundary and its individual fixtures; keep its location separate from the bedroom."
    },
    "detail_hi": {
      "reason": "ये कार्य एक ही कक्ष में हो सकते हैं, लेकिन उनकी फिटिंग और आने-जाने की जरूरतें अलग हैं।",
      "observation": "टॉयलेट, सिंक, शॉवर, द्वार और मौजूद खिड़की या हवा निकास की जगह चिह्नित करें। स्नान के उपयोग वाले भाग को पहचानें।",
      "mistake": "स्नानघर, अलग शौचालय और संयुक्त शौच-स्नान कक्ष को एक ही विन्यास मानना।",
      "faq_question": "जुड़े हुए स्नानघर को कैसे दर्ज करें?",
      "faq_answer": "स्नानघर की सीमा और अलग-अलग फिटिंग चिह्नित करें; उसकी स्थिति शयनकक्ष से अलग दर्ज करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "stairs",
    "label_en": "Staircase",
    "label_hi": "सीढ़ियाँ",
    "guidance_en": "Map the staircase as a connection between floors and keep the existing steps easy to use.",
    "guidance_hi": "सीढ़ियों को तलों के जुड़ाव के रूप में दर्ज करें और मौजूदा पायदानों का उपयोग सहज रखें।",
    "remedy_en": "Give shoes, boxes and loose household items another storage place, keeping steps and existing landings free.",
    "remedy_hi": "जूते, डिब्बे और खुला सामान किसी अन्य भंडारण में रखें ताकि पायदान और बीच की जगह खाली रहे।",
    "detail_en": {
      "reason": "The staircase belongs to the home's circulation pattern rather than to a single room.",
      "observation": "Draw the stair footprint, starting point, upward arrow, landings and the floors it connects.",
      "mistake": "Recording the direction of ascending steps as the location of the entire staircase.",
      "faq_question": "Do I include the stairs on every floor?",
      "faq_answer": "Mark where each flight and landing lies on the relevant plan, with an arrow showing where it goes."
    },
    "detail_hi": {
      "reason": "सीढ़ियाँ किसी एक कक्ष के बजाय घर के आने-जाने के क्रम का हिस्सा हैं।",
      "observation": "सीढ़ी की सीमा, शुरुआती बिंदु, ऊपर जाने का तीर, बीच के समतल भाग और जुड़े हुए तल चिह्नित करें।",
      "mistake": "चढ़ने की दिशा को पूरी सीढ़ी के स्थान की दिशा समझना।",
      "faq_question": "क्या हर तल पर सीढ़ी दिखानी चाहिए?",
      "faq_answer": "जिस तल पर सीढ़ी का भाग और उसका समतल स्थान आता है, उस योजना में उसे तीर सहित चिह्नित करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "balcony",
    "label_en": "Balcony",
    "label_hi": "बालकनी",
    "guidance_en": "Note the balcony's actual location, everyday use and access from the adjoining room.",
    "guidance_hi": "बालकनी की वास्तविक स्थिति, रोज़ का उपयोग और पास के कक्ष से पहुँच दर्ज करें।",
    "remedy_en": "Arrange existing lightweight outdoor furniture so reaching the doorway remains easy. Leave the balcony structure and railings unchanged.",
    "remedy_hi": "सामने के द्वार तक सरल पहुँच रखते हुए मौजूद हल्की बाहरी कुर्सियाँ व्यवस्थित करें। बालकनी की संरचना और रेलिंग यथावत रखें।",
    "detail_en": {
      "reason": "A balcony is a transition between indoor and outdoor space and works best when its intended activity remains convenient.",
      "observation": "Draw the balcony footprint, adjoining room, door swing and the space already occupied by movable items.",
      "mistake": "Ignoring which room provides access to the balcony or confusing its edge facing with its location on the plan.",
      "faq_question": "How do I record a bedroom balcony?",
      "faq_answer": "Draw it as a separate adjoining area even if it can only be entered through that bedroom."
    },
    "detail_hi": {
      "reason": "बालकनी भीतर और बाहर की जगह के बीच का भाग है। जिस काम के लिए उसका उपयोग होता है, उसके लिए सुविधाजनक व्यवस्था उपयोगी है।",
      "observation": "बालकनी की सीमा, पास का कक्ष, द्वार के खुलने की जगह और चल वस्तुओं से घिरे क्षेत्र योजना में चिह्नित करें।",
      "mistake": "बालकनी तक पहुँच वाले कक्ष को भूलना या बाहर की ओर उसके मुख को योजना में उसका स्थान समझना।",
      "faq_question": "शयनकक्ष से जुड़ी बालकनी कैसे दर्ज करें?",
      "faq_answer": "केवल उसी शयनकक्ष से प्रवेश हो तब भी उसे पास के अलग क्षेत्र के रूप में चिह्नित करें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "water-tank",
    "label_en": "Water source",
    "label_hi": "जल स्रोत और टंकी",
    "guidance_en": "Identify every water source and storage location by its actual function and level.",
    "guidance_hi": "हर जल स्रोत और जल भंडारण स्थान की वास्तविक भूमिका और उसका स्तर अलग पहचानें।",
    "remedy_en": "Keep a labelled record of current water facilities and where their existing access points are. Leave structural, pipe and equipment arrangements unchanged.",
    "remedy_hi": "वर्तमान जल सुविधाओं और उनकी मौजूद पहुँच-बिंदुओं का नाम सहित विवरण रखें। संरचना, पाइप और उपकरण की व्यवस्था यथावत रखें।",
    "detail_en": {
      "reason": "A well, underground tank and overhead tank are distinct facilities with different practical requirements.",
      "observation": "Mark each facility separately on the appropriate floor or site plan. Note whether it supplies, stores or distributes water, and record existing service access.",
      "mistake": "Describing all water-related facilities as a single point even when they occur at separate locations or levels.",
      "faq_question": "Can one plan include both a borewell and an overhead tank?",
      "faq_answer": "Yes. Give them separate labels and indicate their levels clearly."
    },
    "detail_hi": {
      "reason": "कुआँ, भूमिगत टंकी और ऊपर रखी टंकी अलग सुविधाएँ हैं। उनकी व्यावहारिक जरूरतें भी भिन्न हैं।",
      "observation": "प्रत्येक सुविधा का स्थल या संबंधित तल की योजना पर अलग चिह्न बनाएँ। वह जल प्राप्त करने, रखने या वितरण के लिए है, इसे लिखें। मौजूदा सेवा पहुँच भी दर्ज करें।",
      "mistake": "अलग स्थानों या स्तरों पर मौजूद सभी जल सुविधाओं को एक ही बिंदु के रूप में दर्ज करना।",
      "faq_question": "क्या बोरवेल और छत की टंकी दोनों दिखा सकते हैं?",
      "faq_answer": "हाँ। अलग नाम लगाएँ और दोनों के स्तर स्पष्ट लिखें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "parking",
    "label_en": "Parking",
    "label_hi": "पार्किंग",
    "guidance_en": "Record the space used for parking and the route a vehicle follows to enter and leave.",
    "guidance_hi": "वाहन रखने की जगह और वहाँ आने व वापस निकलने का वाहन मार्ग अलग दर्ज करें।",
    "remedy_en": "Keep movable belongings out of the designated parking space and store vehicle accessories in their existing assigned place.",
    "remedy_hi": "चल घरेलू सामान निर्धारित पार्किंग से दूर रखें और वाहन से जुड़ी वस्तुओं को उनकी मौजूद तय जगह पर रखें।",
    "detail_en": {
      "reason": "Parking involves a vehicle's occupied footprint and its approach, both of which must fit the available arrangement.",
      "observation": "Draw the normal parked vehicle positions, the gate, the driving route and the route people use to reach the home.",
      "mistake": "Recording only the direction a parked vehicle faces instead of the parking area's location and entry path.",
      "faq_question": "Should shared apartment parking be on my flat plan?",
      "faq_answer": "Mark it on the shared building or site plan. Keep the flat's own layout as a separate view."
    },
    "detail_hi": {
      "reason": "पार्किंग में वाहन से घिरी जगह और उस तक पहुँच, दोनों उपलब्ध विन्यास में समानी चाहिए।",
      "observation": "सामान्य वाहन स्थान, द्वार, वाहन मार्ग और लोगों के घर तक जाने वाले रास्ते योजना पर चिह्नित करें।",
      "mistake": "पार्किंग की स्थिति और प्रवेश मार्ग के बजाय सिर्फ़ खड़े वाहन का मुख दर्ज करना।",
      "faq_question": "फ्लैट की योजना में साझा पार्किंग दिखाएँ?",
      "faq_answer": "उसे साझा भवन या परिसर की योजना पर चिह्नित करें। अपने फ्लैट का विन्यास अलग रखें।"
    }
  },
  {
    "property_type": "residential",
    "space_type": "centre",
    "label_en": "Brahmasthan or centre",
    "label_hi": "ब्रह्मस्थान या मध्य भाग",
    "guidance_en": "Use the centre of the property you are reviewing as the reference point for locating its areas.",
    "guidance_hi": "जिस संपत्ति की समीक्षा कर रहे हैं, उसका मध्य बिंदु अन्य क्षेत्रों की स्थिति पहचानने का संदर्भ बनाएँ।",
    "remedy_en": "Arrange freely movable household items so the existing middle area remains convenient to use and move through.",
    "remedy_hi": "घर की चल वस्तुओं को इस तरह व्यवस्थित कर सकते हैं कि मौजूदा मध्य भाग का उपयोग और आवागमन सुविधाजनक बना रहे।",
    "detail_en": {
      "reason": "Traditional planning grids distinguish a central region around which the other parts of a plan are described.",
      "observation": "Outline the actual flat, house or plot boundary and mark the calculated centre. If more than one floor is involved, identify the selected floor and its corresponding boundary. Note the existing activities and features in the central area.",
      "mistake": "Using the centre of the drawing sheet as the centre of the property on an irregular or off-centre plan.",
      "faq_question": "Is the centre a compass direction?",
      "faq_answer": "The centre is the reference location from which other positions are measured. The compass sectors extend outward from it."
    },
    "detail_hi": {
      "reason": "पारंपरिक नियोजन मंडल में एक मध्य क्षेत्र होता है, जिसके आसपास योजना के अन्य भागों का वर्णन किया जाता है।",
      "observation": "वास्तविक फ्लैट, मकान या भूखंड की सीमा बनाकर गणना से प्राप्त मध्य चिह्नित करें। कई तल हों तो चुना हुआ तल और उसकी वास्तविक सीमा स्पष्ट रखें। मध्य भाग का वर्तमान उपयोग और वहाँ की मौजूद वस्तुएँ दर्ज करें।",
      "mistake": "अनियमित या एक ओर बनी योजना में कागज़ के मध्य को संपत्ति का मध्य मान लेना।",
      "faq_question": "क्या मध्य भाग भी कंपास की एक दिशा है?",
      "faq_answer": "मध्य वह संदर्भ स्थान है जिससे अन्य भागों की स्थिति मापी जाती है। कंपास के दिशा क्षेत्र इस संदर्भ के चारों ओर होते हैं।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "entrance",
    "label_en": "Main gate",
    "label_hi": "मुख्य द्वार",
    "guidance_en": "Map the gate your people and vehicles actually use.",
    "guidance_hi": "उस द्वार को चिह्नित करें जिससे लोग और वाहन वास्तव में आते-जाते हैं।",
    "remedy_en": "Improve existing gate labels and provide clear arrival instructions.",
    "remedy_hi": "मौजूदा द्वारों के नाम स्पष्ट करें और आने की जानकारी व्यवस्थित रखें।",
    "detail_en": {
      "reason": "An industrial gate connects the plot to the surrounding road network and determines how separate journeys enter the property.",
      "observation": "Mark the vehicle gate, staff entrance, gate facing, security checkpoint and delivery approach. Distinguish the gate position from its outward facing.",
      "mistake": "Using the production building's personnel door as the plot gate.",
      "faq_question": "What if we have two gates?",
      "faq_answer": "Mark each and identify its usual purpose, such as employee access or freight."
    },
    "detail_hi": {
      "reason": "औद्योगिक द्वार भूखंड को सड़क से जोड़ता है और परिसर में प्रवेश करने वाले अलग-अलग मार्गों का आधार बनता है।",
      "observation": "वाहन द्वार, कर्मचारी प्रवेश, द्वार का मुख, सुरक्षा चौकी और मालवाहक मार्ग दिखाएँ। द्वार का स्थान और मुख अलग लिखें।",
      "mistake": "उत्पादन भवन के कर्मचारी द्वार को पूरे भूखंड का प्रवेश मान लेना।",
      "faq_question": "दो द्वार हों तो क्या करें?",
      "faq_answer": "दोनों चिह्नित करें और कर्मचारी या मालवाहक प्रवेश जैसे उनके सामान्य उपयोग लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "administration",
    "label_en": "Administration office",
    "label_hi": "प्रशासनिक कार्यालय",
    "guidance_en": "Record the office as a distinct work area within the industrial property.",
    "guidance_hi": "प्रशासनिक कार्यालय औद्योगिक परिसर में अलग कार्य क्षेत्र के रूप में दर्ज करें।",
    "remedy_en": "Arrange movable files by task, and place visitor information at the existing reception point.",
    "remedy_hi": "चलायमान फाइलें काम के क्रम में रखें और आगंतुकों की जानकारी मौजूदा स्वागत स्थान पर रखें।",
    "detail_en": {
      "reason": "Administration links visitors, records, planning and the operating departments.",
      "observation": "Locate the office boundary, entry, desks, file storage and the route from its door to production.",
      "mistake": "Treating staff desk facing and the office building's position as one measurement.",
      "faq_question": "Can an office inside a shed be marked separately?",
      "faq_answer": "Yes. Outline its actual enclosed area within that shed."
    },
    "detail_hi": {
      "reason": "प्रशासन आगंतुकों, अभिलेखों, कार्य नियोजन और संचालन विभागों को जोड़ता है।",
      "observation": "कार्यालय की सीमा, प्रवेश, डेस्क, फाइल रखने की जगह और उत्पादन तक का मार्ग दिखाएँ।",
      "mistake": "कर्मचारियों की डेस्क के मुख और कार्यालय भवन के स्थान को एक माप मानना।",
      "faq_question": "शेड के अंदर कार्यालय अलग दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। शेड के भीतर कार्यालय की वास्तविक सीमा चिह्नित करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "boiler",
    "label_en": "Boiler",
    "label_hi": "बॉयलर",
    "guidance_en": "Record the installed boiler and the designated inspection area on your existing plan.",
    "guidance_hi": "स्थापित बॉयलर और निर्धारित निरीक्षण क्षेत्र को मौजूदा योजना पर दर्ज करें।",
    "remedy_en": "Keep its records together at the designated office and update the plan label when documentation changes.",
    "remedy_hi": "निर्धारित कार्यालय में इसके अभिलेख एक जगह रखें और दस्तावेज़ बदलने पर योजना का नाम अद्यतन करें।",
    "detail_en": {
      "reason": "A boiler is part of the site's process and service infrastructure.",
      "observation": "Label the boiler footprint, relevant service entrance and the approved area reserved for maintenance access.",
      "mistake": "Inferring a suitable boiler site from a kitchen's traditional orientation.",
      "faq_question": "Can I review the boiler without entering the equipment area?",
      "faq_answer": "Yes. Use the current approved service drawing and record its identified location."
    },
    "detail_hi": {
      "reason": "बॉयलर स्थल की उत्पादन प्रक्रिया और सेवा सुविधाओं का हिस्सा है।",
      "observation": "बॉयलर की सीमा, संबंधित सेवा प्रवेश और रखरखाव के लिए निर्धारित क्षेत्र लिखें।",
      "mistake": "रसोई की पारंपरिक दिशा से बॉयलर का स्थान तय करना।",
      "faq_question": "क्या उपकरण क्षेत्र में जाए बिना बॉयलर का स्थान दर्ज किया जा सकता है?",
      "faq_answer": "हाँ। वर्तमान स्वीकृत सेवा योजना पर उसका दर्ज स्थान उपयोग करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "generator",
    "label_en": "Generator",
    "label_hi": "जनरेटर",
    "guidance_en": "Identify the generator's actual equipment enclosure.",
    "guidance_hi": "जनरेटर के वास्तविक उपकरण क्षेत्र की पहचान करें।",
    "remedy_en": "Keep equipment identification and maintenance paperwork current at the designated records location.",
    "remedy_hi": "निर्धारित अभिलेख स्थान पर उपकरण की पहचान और रखरखाव के कागज़ अद्यतन रखें।",
    "detail_en": {
      "reason": "Its dedicated location and associated services are different from ordinary occupied rooms.",
      "observation": "Mark the enclosure, existing service approach and fixed infrastructure boundaries, using the approved drawing.",
      "mistake": "Marking only the nearby administrative room because it is easier to find.",
      "faq_question": "What if the generator is outdoors?",
      "faq_answer": "Mark the outdoor enclosure or installation footprint on the site plan."
    },
    "detail_hi": {
      "reason": "उसका निर्धारित स्थान और संबंधित सेवाएँ सामान्य उपयोग वाले कमरे से अलग होती हैं।",
      "observation": "स्वीकृत चित्र से उपकरण की सीमा, मौजूदा सेवा मार्ग और स्थापित ढाँचे की सीमा लिखें।",
      "mistake": "आसानी से पहचान आने वाले पास के कार्यालय को ही जनरेटर का स्थान मान लेना।",
      "faq_question": "जनरेटर भवन के बाहर हो तो?",
      "faq_answer": "स्थल योजना में उसका बाहरी उपकरण क्षेत्र चिह्नित करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "machinery",
    "label_en": "Machinery",
    "label_hi": "मशीनरी",
    "guidance_en": "Describe machine groups by their actual position and operation.",
    "guidance_hi": "मशीन समूहों को उनके वास्तविक स्थान और काम के अनुसार दर्ज करें।",
    "remedy_en": "Refresh machine IDs and maintain a current diagram of process handovers.",
    "remedy_hi": "मशीनों की पहचान अद्यतन रखें और प्रक्रिया के हस्तांतरण का ताज़ा चित्र बनाएँ।",
    "detail_en": {
      "reason": "A machine layout reflects the sequence and kinds of work performed in the production hall.",
      "observation": "Trace the outlines of major machines, identify light and heavy equipment in your inventory, and add arrows for established process routes.",
      "mistake": "Applying one direction to every machine in a large hall.",
      "faq_question": "How should a long production line be recorded?",
      "faq_answer": "Outline its full extent and label the separate machine groups."
    },
    "detail_hi": {
      "reason": "मशीनों की व्यवस्था से उत्पादन हॉल में होने वाले काम और उनका क्रम समझ आता है।",
      "observation": "प्रमुख मशीनों की सीमाएँ, सूची में दर्ज हल्के और भारी उपकरण और वर्तमान प्रक्रिया मार्ग तीर से दिखाएँ।",
      "mistake": "बड़े हॉल की हर मशीन को एक ही दिशा का मान लेना।",
      "faq_question": "लंबी उत्पादन लाइन कैसे दर्ज करें?",
      "faq_answer": "उसकी पूरी सीमा बनाएँ और अलग मशीन समूहों के नाम लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "raw-material-storage",
    "label_en": "Raw material storage",
    "label_hi": "कच्चे माल का भंडारण",
    "guidance_en": "Separate the places where incoming materials are received and held.",
    "guidance_hi": "आने वाले कच्चे माल की प्राप्ति और भंडारण के स्थान अलग पहचानें।",
    "remedy_en": "Update stock-location labels and arrange inventory records by material group.",
    "remedy_hi": "भंडार के स्थानों की पहचान अद्यतन करें और माल की सूची सामग्री के समूह के अनुसार रखें।",
    "detail_en": {
      "reason": "Materials may have different handling, identification and storage arrangements.",
      "observation": "Label material categories and approved storage locations, and trace the established path from receipt to the relevant production stage.",
      "mistake": "Recording one general store when incoming materials occupy several distinct locations.",
      "faq_question": "Should the store and receiving bay share one marker?",
      "faq_answer": "Mark each function separately, even when they are adjacent."
    },
    "detail_hi": {
      "reason": "अलग सामग्री के रखरखाव, पहचान और भंडारण की व्यवस्था भिन्न हो सकती है।",
      "observation": "सामग्री की श्रेणियाँ, निर्धारित भंडारण स्थान और प्राप्ति से संबंधित उत्पादन चरण तक का वर्तमान मार्ग लिखें।",
      "mistake": "कई अलग स्थानों में रखे कच्चे माल के लिए एक ही सामान्य भंडार लिखना।",
      "faq_question": "भंडार और माल प्राप्ति क्षेत्र का एक ही चिह्न रखें?",
      "faq_answer": "पास-पास होने पर भी दोनों उपयोग अलग चिह्नित करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "finished-goods-storage",
    "label_en": "Finished goods storage",
    "label_hi": "तैयार माल का भंडारण",
    "guidance_en": "Identify where packed or completed products wait for shipment.",
    "guidance_hi": "भेजे जाने से पहले पैक या तैयार उत्पाद जहाँ रहते हैं, वह स्थान पहचानें।",
    "remedy_en": "Match location labels to the current inventory and arrange order documentation at the existing desk.",
    "remedy_hi": "स्थान के नाम माल सूची से मिलाएँ और आदेश के दस्तावेज़ मौजूदा डेस्क पर व्यवस्थित रखें।",
    "detail_en": {
      "reason": "Finished stock is linked to the picking and dispatch sequence.",
      "observation": "Mark existing finished-stock locations, picking points and the route to dispatch staging.",
      "mistake": "Combining completed stock and work in progress in one area label.",
      "faq_question": "What if different orders use different storage rows?",
      "faq_answer": "Show the existing rows or groups individually."
    },
    "detail_hi": {
      "reason": "तैयार माल का संबंध माल चुनने और प्रेषण के क्रम से है।",
      "observation": "तैयार माल के वर्तमान स्थान, माल चुनने के बिंदु और प्रेषण से पहले रखने की जगह तक का रास्ता दिखाएँ।",
      "mistake": "तैयार और प्रक्रियाधीन माल को एक ही क्षेत्र का नाम देना।",
      "faq_question": "अलग आदेशों का माल अलग कतारों में हो तो?",
      "faq_answer": "वर्तमान कतारें या समूह अलग-अलग दिखाएँ।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "dispatch",
    "label_en": "Dispatch",
    "label_hi": "प्रेषण",
    "guidance_en": "Map the point where completed orders are prepared for handover.",
    "guidance_hi": "तैयार आदेशों को सुपुर्द करने से पहले जिस जगह तैयार किया जाता है, वह चिह्नित करें।",
    "remedy_en": "Arrange shipment labels and documents in the order in which existing dispatches are handled.",
    "remedy_hi": "मौजूदा प्रेषण के क्रम में माल के लेबल और दस्तावेज़ रखें।",
    "detail_en": {
      "reason": "Dispatch brings together order verification, packing records and shipment movement.",
      "observation": "Distinguish the packing table, shipment staging, documentation desk and loading handoff.",
      "mistake": "Using the location of the vehicle gate as the dispatch area.",
      "faq_question": "Where do I mark pre-packed orders?",
      "faq_answer": "Identify the designated staging point where those orders wait."
    },
    "detail_hi": {
      "reason": "प्रेषण में आदेश की जाँच, पैकिंग के अभिलेख और माल रवाना करने की प्रक्रिया जुड़ी होती है।",
      "observation": "पैकिंग मेज़, भेजने से पहले माल का स्थान, दस्तावेज़ डेस्क और लोडिंग को सुपुर्द करने का बिंदु अलग दिखाएँ।",
      "mistake": "वाहन द्वार की स्थिति को ही प्रेषण क्षेत्र समझ लेना।",
      "faq_question": "पहले से पैक किए आदेश कहाँ चिह्नित करें?",
      "faq_answer": "उन्हें रखने का निर्धारित अस्थायी स्थान पहचानें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "effluent",
    "label_en": "Water and effluent",
    "label_hi": "जल एवं अपशिष्ट जल",
    "guidance_en": "Identify water supply and wastewater facilities as distinct functions.",
    "guidance_hi": "जल आपूर्ति और अपशिष्ट जल सुविधाओं को अलग उपयोग के रूप में पहचानें।",
    "remedy_en": "Maintain a clearly labelled copy of the existing service plan at the records location.",
    "remedy_hi": "अभिलेख स्थान पर वर्तमान सेवा योजना की स्पष्ट नाम वाली प्रति रखें।",
    "detail_en": {
      "reason": "Water entering the property and used water leaving a process follow different service routes.",
      "observation": "Use the approved service plan to label existing inlets, water facilities, treatment area and discharge point.",
      "mistake": "Treating a water storage feature and an effluent plant as the same kind of area.",
      "faq_question": "Can I record the area without changing any pipes?",
      "faq_answer": "Yes. The review documents the existing installation."
    },
    "detail_hi": {
      "reason": "परिसर में आने वाले पानी और प्रक्रिया के बाद निकलने वाले पानी के सेवा मार्ग अलग होते हैं।",
      "observation": "स्वीकृत सेवा योजना से मौजूदा जल प्रवेश, जल सुविधा, उपचार क्षेत्र और निकास बिंदु लिखें।",
      "mistake": "जल भंडारण और अपशिष्ट जल संयंत्र को एक ही तरह का क्षेत्र मान लेना।",
      "faq_question": "क्या पाइप बदले बिना क्षेत्र दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। समीक्षा में मौजूदा व्यवस्था का विवरण लिया जाता है।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "electrical",
    "label_en": "Electrical room",
    "label_hi": "विद्युत कक्ष",
    "guidance_en": "Locate the existing transformer or electrical room using its designated plan.",
    "guidance_hi": "निर्धारित योजना से वर्तमान ट्रांसफॉर्मर या विद्युत कक्ष का स्थान पहचानें।",
    "remedy_en": "Update the equipment index and keep a copy of the drawing at the established document station.",
    "remedy_hi": "उपकरणों की सूची अद्यतन करें और निर्धारित दस्तावेज़ स्थान पर चित्र की प्रति रखें।",
    "detail_en": {
      "reason": "Electrical installations have specialised service boundaries and documented access.",
      "observation": "Label the existing electrical room, equipment footprint and the authorised service approach shown on the approved drawing.",
      "mistake": "Using a desk power socket to represent the entire electrical installation.",
      "faq_question": "What if the transformer is in a separate yard?",
      "faq_answer": "Mark that existing yard on the site plan."
    },
    "detail_hi": {
      "reason": "विद्युत उपकरणों के लिए अलग सेवा सीमाएँ और दर्ज पहुँच होती है।",
      "observation": "स्वीकृत चित्र पर विद्युत कक्ष, उपकरण की सीमा और अधिकृत सेवा मार्ग के नाम लिखें।",
      "mistake": "डेस्क के बिजली सॉकेट को पूरे विद्युत संयंत्र का स्थान मानना।",
      "faq_question": "ट्रांसफॉर्मर अलग यार्ड में हो तो?",
      "faq_answer": "स्थल योजना पर वह मौजूदा यार्ड चिह्नित करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "loading",
    "label_en": "Loading bay",
    "label_hi": "लोडिंग क्षेत्र",
    "guidance_en": "Record each active loading and unloading point.",
    "guidance_hi": "हर सक्रिय माल चढ़ाने और उतारने का स्थान दर्ज करें।",
    "remedy_en": "Keep loading schedules and existing bay numbers easy to match.",
    "remedy_hi": "लोडिंग का समय और मौजूदा स्थान क्रमांक आसानी से मिल सकें, ऐसी सूची रखें।",
    "detail_en": {
      "reason": "The bay is the connection between the goods-handling area and vehicle access.",
      "observation": "Draw the existing bay locations, truck approach and designated vehicle waiting or turning area.",
      "mistake": "Labelling an empty parking space as an operating loading bay.",
      "faq_question": "Two bays share a truck approach. How should I mark them?",
      "faq_answer": "Use two bay labels and one shared approach line."
    },
    "detail_hi": {
      "reason": "लोडिंग क्षेत्र माल संभालने की जगह और वाहनों की पहुँच को जोड़ता है।",
      "observation": "मौजूदा लोडिंग स्थान, ट्रक के आने की राह और निर्धारित वाहन प्रतीक्षा या मोड़ क्षेत्र दिखाएँ।",
      "mistake": "खाली पार्किंग को सक्रिय लोडिंग क्षेत्र के रूप में चिह्नित करना।",
      "faq_question": "दो लोडिंग स्थानों का रास्ता साझा है तो?",
      "faq_answer": "दोनों के अलग नाम लिखें और साझा मार्ग एक रेखा से दिखाएँ।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "security",
    "label_en": "Security cabin",
    "label_hi": "सुरक्षा चौकी",
    "guidance_en": "Locate the actual check-in and security point.",
    "guidance_hi": "वास्तविक प्रवेश जाँच और सुरक्षा का स्थान पहचानें।",
    "remedy_en": "Organise the visitor register and movable desk accessories in the present cabin.",
    "remedy_hi": "मौजूदा चौकी में आगंतुक रजिस्टर और डेस्क की चलायमान वस्तुएँ व्यवस्थित करें।",
    "detail_en": {
      "reason": "The cabin supports access management, communication and visitor records.",
      "observation": "Mark its position, gate sightline, visitor waiting point and the existing route to the controlled entrance.",
      "mistake": "Recording the gate's location as the cabin's location when the cabin sits separately.",
      "faq_question": "What if there is no cabin?",
      "faq_answer": "Mark the designated check-in point if your property has one."
    },
    "detail_hi": {
      "reason": "चौकी प्रवेश व्यवस्था, संचार और आगंतुक अभिलेख संभालने में मदद करती है।",
      "observation": "चौकी, वहाँ से द्वार की दृश्य रेखा, आगंतुक प्रतीक्षा बिंदु और नियंत्रित प्रवेश तक का वर्तमान मार्ग लिखें।",
      "mistake": "अलग बनी चौकी के लिए द्वार की स्थिति को ही चौकी की स्थिति लिखना।",
      "faq_question": "चौकी न हो तो?",
      "faq_answer": "परिसर में निर्धारित प्रवेश जाँच बिंदु हो तो उसे चिह्नित करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "parking",
    "label_en": "Parking",
    "label_hi": "पार्किंग",
    "guidance_en": "Distinguish staff, visitor and freight parking as used today.",
    "guidance_hi": "वर्तमान कर्मचारी, आगंतुक और मालवाहक पार्किंग अलग पहचानें।",
    "remedy_en": "Update the existing parking diagram and make the space identifiers legible.",
    "remedy_hi": "मौजूदा पार्किंग का चित्र अद्यतन करें और स्थानों की पहचान साफ लिखें।",
    "detail_en": {
      "reason": "Each parking group serves a different journey within the site.",
      "observation": "Trace the designated spaces and their existing approach, then distinguish freight waiting areas from passenger-vehicle spaces.",
      "mistake": "Counting the truck turning area as a row of parked vehicles.",
      "faq_question": "Is a shared parking area part of our unit?",
      "faq_answer": "Show it on the wider site plan and record its connection to your unit."
    },
    "detail_hi": {
      "reason": "हर पार्किंग समूह परिसर में अलग प्रकार की आवाजाही से जुड़ा होता है।",
      "observation": "निर्धारित वाहन स्थान और उनके वर्तमान मार्ग दिखाएँ। मालवाहक वाहनों की प्रतीक्षा और सामान्य वाहन स्थान अलग रखें।",
      "mistake": "ट्रक के मोड़ने की जगह को पार्किंग की कतार में गिनना।",
      "faq_question": "साझा पार्किंग हमारी इकाई का हिस्सा है?",
      "faq_answer": "बड़ी स्थल योजना पर उसे दिखाएँ और अपनी इकाई से उसका संबंध दर्ज करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "toilet",
    "label_en": "Worker washrooms",
    "label_hi": "कर्मचारी शौचालय",
    "guidance_en": "Map the washrooms employees actually use on the site.",
    "guidance_hi": "कर्मचारी वास्तव में जिन शौचालयों का उपयोग करते हैं, उन्हें योजना पर दिखाएँ।",
    "remedy_en": "Keep movable amenities organised and use existing facility labels.",
    "remedy_hi": "चलायमान उपयोग की वस्तुएँ व्यवस्थित रखें और मौजूदा सुविधा सूचक नाम उपयोग करें।",
    "detail_en": {
      "reason": "Their distribution relates to the working areas and the route people take.",
      "observation": "Identify each facility, entry and the established access from the relevant work area separately.",
      "mistake": "Assuming a single washroom marker covers facilities in different buildings or on different levels.",
      "faq_question": "How do I record a shared unit?",
      "faq_answer": "Mark the shared facility on the site plan and label the access from your department."
    },
    "detail_hi": {
      "reason": "उनकी स्थिति का संबंध कार्य क्षेत्र और वहाँ तक जाने वाले मार्ग से है।",
      "observation": "हर सुविधा, उसका प्रवेश और संबंधित कार्य क्षेत्र से वर्तमान पहुँच अलग पहचानें।",
      "mistake": "अलग भवनों या मंज़िलों की सुविधाओं के लिए एक ही चिह्न रखना।",
      "faq_question": "साझा सुविधा कैसे लिखें?",
      "faq_answer": "स्थल योजना पर साझा शौचालय दिखाएँ और अपने विभाग से उसका रास्ता लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "canteen",
    "label_en": "Canteen",
    "label_hi": "कैंटीन",
    "guidance_en": "Record seating and food-service activities separately.",
    "guidance_hi": "बैठने और भोजन परोसने के उपयोग अलग दर्ज करें।",
    "remedy_en": "Arrange movable dining accessories within the existing seating plan and keep the menu information visible.",
    "remedy_hi": "वर्तमान बैठक व्यवस्था में भोजन की चलायमान सामग्री व्यवस्थित करें और सूची स्पष्ट रखें।",
    "detail_en": {
      "reason": "A staff canteen brings together meal preparation or service, dining and staff movement.",
      "observation": "Locate the service counter, dining tables, any cooking area and the established employee route from production.",
      "mistake": "Using the kitchen position as the location of the whole canteen.",
      "faq_question": "What if meals arrive ready-made?",
      "faq_answer": "Label the food receiving and serving point along with the dining area."
    },
    "detail_hi": {
      "reason": "कर्मचारी कैंटीन में भोजन तैयार करना या परोसना, खाना और कर्मचारियों की आवाजाही जुड़ी होती है।",
      "observation": "काउंटर, भोजन मेज़, रसोई हो तो उसका स्थान और उत्पादन से कर्मचारियों का मौजूदा मार्ग दिखाएँ।",
      "mistake": "रसोई की स्थिति को पूरी कैंटीन का स्थान समझना।",
      "faq_question": "तैयार खाना बाहर से आए तो?",
      "faq_answer": "भोजन प्राप्त और परोसने का स्थान भोजन क्षेत्र के साथ दर्ज करें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "production",
    "label_en": "Production area",
    "label_hi": "उत्पादन क्षेत्र",
    "guidance_en": "Map activities in the order the product moves through the plant.",
    "guidance_hi": "उत्पाद संयंत्र में जिस क्रम से आगे बढ़ता है, उसी क्रम में गतिविधियाँ दिखाएँ।",
    "remedy_en": "Keep stage labels and current work-sequence documentation aligned with the approved arrangement.",
    "remedy_hi": "चरणों के नाम और कार्य क्रम का विवरण स्वीकृत व्यवस्था के अनुसार अद्यतन रखें।",
    "detail_en": {
      "reason": "Separate production stages explain how the functional areas relate to one another.",
      "observation": "Trace each process footprint, inspection points, work-in-progress locations and the established handover routes.",
      "mistake": "Assigning one location marker to a production line that spans an entire building.",
      "faq_question": "How do I label a hall with multiple product lines?",
      "faq_answer": "Outline and name each relevant line or activity."
    },
    "detail_hi": {
      "reason": "उत्पादन के अलग चरणों से कार्य क्षेत्रों का आपसी संबंध समझ आता है।",
      "observation": "हर प्रक्रिया की सीमा, निरीक्षण बिंदु, प्रक्रियाधीन माल के स्थान और वर्तमान हस्तांतरण मार्ग दिखाएँ।",
      "mistake": "पूरे भवन में फैली उत्पादन लाइन को एक ही स्थान चिह्न देना।",
      "faq_question": "कई उत्पादन लाइन वाले हॉल को कैसे नाम दें?",
      "faq_answer": "हर संबंधित लाइन या गतिविधि की सीमा और नाम अलग लिखें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "utilities",
    "label_en": "General utilities",
    "label_hi": "अन्य उपयोगिताएँ",
    "guidance_en": "Record each installed service by its own function.",
    "guidance_hi": "स्थापित प्रत्येक सेवा को उसके अपने उपयोग के अनुसार दर्ज करें।",
    "remedy_en": "Create an index linking each service label to the correct current drawing.",
    "remedy_hi": "ऐसी सूची रखें जो हर सेवा के नाम को उसके वर्तमान सही चित्र से जोड़े।",
    "detail_en": {
      "reason": "A site's water, electrical, compressed-air and other services support different equipment and activities.",
      "observation": "Use the approved service layout to identify the specific utility rooms, equipment locations and recorded service corridors.",
      "mistake": "Grouping every service under a single room marker when equipment is distributed around the site.",
      "faq_question": "Can I mark utilities outside the main block?",
      "faq_answer": "Yes. Use the overall site drawing for those existing installations."
    },
    "detail_hi": {
      "reason": "जल, बिजली, संपीड़ित वायु और अन्य सुविधाएँ अलग उपकरणों और गतिविधियों को सहारा देती हैं।",
      "observation": "स्वीकृत सेवा चित्र से अलग उपयोगिता कक्ष, उपकरण के स्थान और दर्ज सेवा गलियारे पहचानें।",
      "mistake": "पूरे स्थल पर फैले उपकरणों को एक ही सेवा कक्ष का चिह्न देना।",
      "faq_question": "मुख्य भवन के बाहर की उपयोगिताएँ दर्ज कर सकते हैं?",
      "faq_answer": "हाँ। ऐसी स्थापित सुविधाओं के लिए पूरी स्थल योजना लें।"
    }
  },
  {
    "property_type": "industrial",
    "space_type": "expansion",
    "label_en": "Expansion reserve",
    "label_hi": "विस्तार क्षेत्र",
    "guidance_en": "Distinguish a proposed extension from current property use.",
    "guidance_hi": "प्रस्तावित विस्तार और वर्तमान उपयोग वाले क्षेत्र को अलग रखें।",
    "remedy_en": "Keep an updated copy of the planning sketch with the date of each proposal.",
    "remedy_hi": "हर प्रस्ताव की तारीख के साथ नियोजन चित्र की अद्यतन प्रति रखें।",
    "detail_en": {
      "reason": "A future area can be considered in relation to the existing footprint and the way it is used.",
      "observation": "Mark the available site outline, existing buildings, known site constraints and the proposed footprint on a separate layer.",
      "mistake": "Recording a future warehouse as an existing building.",
      "faq_question": "How can I compare two proposed locations?",
      "faq_answer": "Give each its own clearly labelled draft plan with the same north reference."
    },
    "detail_hi": {
      "reason": "भविष्य के क्षेत्र को मौजूदा भवन और उसके उपयोग के संदर्भ में समझा जा सकता है।",
      "observation": "उपलब्ध स्थल सीमा, मौजूदा भवन, ज्ञात स्थल सीमाएँ और प्रस्तावित ढाँचा अलग परत पर दिखाएँ।",
      "mistake": "भविष्य के गोदाम को मौजूदा भवन के रूप में दर्ज करना।",
      "faq_question": "दो प्रस्तावित जगहों की तुलना कैसे करें?",
      "faq_answer": "एक ही उत्तर संदर्भ वाले दो स्पष्ट नामांकित प्रारूप बनाएँ।"
    }
  },
  {
    "property_type": "office",
    "space_type": "entrance",
    "label_en": "Entrance",
    "label_hi": "प्रवेश",
    "guidance_en": "Identify the entrance used by your business, distinct from the shared building entry.",
    "guidance_hi": "अपने व्यवसाय का उपयोग वाला प्रवेश पहचानें और भवन के साझा द्वार को अलग रखें।",
    "remedy_en": "Place information where arriving visitors can read it easily and keep movable items away from the opening.",
    "remedy_hi": "आगंतुक आसानी से पढ़ सकें, ऐसी जगह जानकारी रखें और द्वार से चलायमान सामान हटाएँ।",
    "detail_en": {
      "reason": "The unit entrance is where staff and customers begin their journey through the workplace.",
      "observation": "Mark the doorway midpoint, outward facing arrow, adjacent signage and route from the common lobby or street.",
      "mistake": "Using the direction of the building gate for a shop that opens onto an internal corridor.",
      "faq_question": "What if we have a staff door and a customer door?",
      "faq_answer": "Label both and record the purpose and facing of each."
    },
    "detail_hi": {
      "reason": "इकाई के प्रवेश से कर्मचारियों और ग्राहकों की कार्यस्थल के भीतर की यात्रा शुरू होती है।",
      "observation": "द्वार का मध्य, बाहर की ओर मुख का तीर, पास के संकेत और सड़क या साझा लॉबी से आने का मार्ग चिह्नित करें।",
      "mistake": "अंदर के गलियारे में खुलने वाली दुकान के लिए भवन के मुख्य द्वार की दिशा लेना।",
      "faq_question": "कर्मचारी और ग्राहक के अलग द्वार हों तो?",
      "faq_answer": "दोनों का नाम, उद्देश्य और मुख की दिशा लिखें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "reception",
    "label_en": "Reception",
    "label_hi": "स्वागत कक्ष",
    "guidance_en": "Mark the reception counter and the space where visitors wait.",
    "guidance_hi": "स्वागत काउंटर और आगंतुकों की प्रतीक्षा का क्षेत्र चिह्नित करें।",
    "remedy_en": "Reposition movable waiting chairs if useful and keep the visitor information within easy view.",
    "remedy_hi": "ज़रूरत के अनुसार चलायमान कुर्सियाँ व्यवस्थित करें और आगंतुकों की जानकारी आसानी से दिखने वाली जगह रखें।",
    "detail_en": {
      "reason": "Reception connects arrival, information and the next destination in the workplace.",
      "observation": "Draw the counter, receptionist's seat, waiting chairs, visitor approach and the orientation of the seating separately.",
      "mistake": "Recording only the desk's facing and overlooking the waiting area.",
      "faq_question": "How do I record reception within a large open office?",
      "faq_answer": "Outline the portion used for visitor enquiries and waiting."
    },
    "detail_hi": {
      "reason": "स्वागत क्षेत्र प्रवेश, जानकारी और कार्यस्थल के अगले गंतव्य को जोड़ता है।",
      "observation": "काउंटर, स्वागत कर्मचारी की सीट, प्रतीक्षा की कुर्सियाँ, आगंतुक मार्ग तथा बैठने का मुख अलग दिखाएँ।",
      "mistake": "केवल डेस्क के मुख को दर्ज करना और प्रतीक्षा क्षेत्र भूल जाना।",
      "faq_question": "बड़े खुले कार्यालय के भीतर स्वागत क्षेत्र कैसे लिखें?",
      "faq_answer": "आगंतुकों से बातचीत और प्रतीक्षा के लिए उपयोग होने वाले हिस्से की सीमा बनाएँ।"
    }
  },
  {
    "property_type": "office",
    "space_type": "owner-cabin",
    "label_en": "Owner or MD cabin",
    "label_hi": "स्वामी या प्रबंध निदेशक कक्ष",
    "guidance_en": "Record both the cabin location and the principal desk arrangement.",
    "guidance_hi": "कक्ष का स्थान और मुख्य डेस्क की व्यवस्था दोनों दर्ज करें।",
    "remedy_en": "Position movable guest seating and desk accessories for comfortable meetings and privacy.",
    "remedy_hi": "बैठक की सुविधा और गोपनीयता के अनुसार चलायमान कुर्सियाँ व डेस्क की वस्तुएँ रखें।",
    "detail_en": {
      "reason": "The cabin may combine individual work, meetings and confidential information.",
      "observation": "Locate the room, chair facing, desk, guest chairs, window and existing file storage.",
      "mistake": "Treating the owner's seated direction as the room's direction.",
      "faq_question": "What if the owner works in an open workspace?",
      "faq_answer": "Mark the actual desk position and facing within the shared space."
    },
    "detail_hi": {
      "reason": "इस कक्ष में व्यक्तिगत काम, बैठक और गोपनीय जानकारी के उपयोग एक साथ हो सकते हैं।",
      "observation": "कमरा, कुर्सी का मुख, डेस्क, आगंतुक कुर्सियाँ, खिड़की और मौजूदा फाइल भंडार दिखाएँ।",
      "mistake": "स्वामी के बैठे हुए मुख को कमरे की दिशा समझ लेना।",
      "faq_question": "स्वामी खुले कार्यस्थल में बैठते हों तो?",
      "faq_answer": "साझा स्थान में वास्तविक डेस्क और उसके मुख की दिशा चिह्नित करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "workstation",
    "label_en": "Workstations",
    "label_hi": "कार्य डेस्क",
    "guidance_en": "Identify the working groups and the way seats face.",
    "guidance_hi": "काम करने वाले समूह और सीटों के मुख की दिशा पहचानें।",
    "remedy_en": "Adjust movable screen positions or desk accessories to manage reflections and make frequently used items convenient.",
    "remedy_hi": "प्रतिबिंब कम करने और नियमित सामान तक सुविधा से पहुँचने के लिए चलायमान स्क्रीन या डेस्क की वस्तुएँ समायोजित करें।",
    "detail_en": {
      "reason": "Desk arrangement affects how staff reach shared resources and use the work area.",
      "observation": "Outline workstation clusters, add seat-facing arrows, and note displays, nearby windows and the routes between groups.",
      "mistake": "Giving everyone the direction of the entire office when desks face different ways.",
      "faq_question": "How can I record hot desks?",
      "faq_answer": "Mark the desk group and the actual facing of its seats, independently of who uses them."
    },
    "detail_hi": {
      "reason": "डेस्क की व्यवस्था से साझा सामग्री और कार्यक्षेत्र तक पहुँच प्रभावित होती है।",
      "observation": "डेस्क समूह की सीमा, सीटों के मुख के तीर, स्क्रीन, पास की खिड़कियाँ और समूहों के बीच के मार्ग लिखें।",
      "mistake": "अलग-अलग दिशा में बैठे सभी कर्मचारियों को पूरे कार्यालय की एक ही दिशा देना।",
      "faq_question": "साझा डेस्क कैसे दर्ज करें?",
      "faq_answer": "डेस्क समूह तथा सीटों का असल मुख लिखें, चाहे उनका उपयोग कोई भी करे।"
    }
  },
  {
    "property_type": "office",
    "space_type": "meeting-room",
    "label_en": "Meeting room",
    "label_hi": "बैठक कक्ष",
    "guidance_en": "Describe how people enter, sit and use the meeting room.",
    "guidance_hi": "बैठक कक्ष में प्रवेश, बैठने और उपयोग की वास्तविक व्यवस्था समझें।",
    "remedy_en": "Arrange movable chairs and presentation materials to suit the usual number of participants.",
    "remedy_hi": "भाग लेने वाले लोगों की सामान्य संख्या के अनुसार चलायमान कुर्सियाँ और प्रस्तुति सामग्री व्यवस्थित करें।",
    "detail_en": {
      "reason": "A useful meeting space supports conversation, collaboration and visibility of shared information.",
      "observation": "Mark the table, chairs, room entry, screen or board and any window that produces reflections on it.",
      "mistake": "Assuming the table's orientation describes every participant's facing.",
      "faq_question": "Can a room used for both meetings and training have two labels?",
      "faq_answer": "Yes. Show the shared footprint and note both activities."
    },
    "detail_hi": {
      "reason": "उपयोगी बैठक स्थान बातचीत, मिलकर काम करने और साझा जानकारी देखने की सुविधा देता है।",
      "observation": "मेज़, कुर्सियाँ, प्रवेश, स्क्रीन या बोर्ड और उस पर प्रतिबिंब डालने वाली खिड़की चिह्नित करें।",
      "mistake": "मेज़ के रुख को हर प्रतिभागी के मुख की दिशा मानना।",
      "faq_question": "बैठक और प्रशिक्षण दोनों करने वाले कक्ष को दो नाम दे सकते हैं?",
      "faq_answer": "हाँ। साझा सीमा दिखाएँ और दोनों उपयोग लिखें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "accounts",
    "label_en": "Accounts and cash counter",
    "label_hi": "लेखा एवं नकद काउंटर",
    "guidance_en": "Mark where records are handled and where transactions take place.",
    "guidance_hi": "लेखा अभिलेखों और लेन-देन के वास्तविक स्थान चिह्नित करें।",
    "remedy_en": "Keep routine stationery and transaction documents ordered at the existing station.",
    "remedy_hi": "सामान्य लेखन सामग्री और लेन-देन के कागज़ मौजूदा स्थान पर क्रम से रखें।",
    "detail_en": {
      "reason": "Accounts processing and customer transactions can be separate work activities.",
      "observation": "Identify the accounts desk, cash counter, employee facing, records location and customer queue where present.",
      "mistake": "Giving a cash counter the location of the entire accounts department.",
      "faq_question": "What if our cash and billing counter is at reception?",
      "faq_answer": "Mark both activities within the reception space."
    },
    "detail_hi": {
      "reason": "लेखा संबंधी काम और ग्राहक से भुगतान लेना अलग कार्य हो सकते हैं।",
      "observation": "लेखा डेस्क, नकद काउंटर, कर्मचारी का मुख, अभिलेख रखने की जगह और ग्राहक कतार हों तो उन्हें दिखाएँ।",
      "mistake": "पूरे लेखा विभाग का स्थान नकद काउंटर को दे देना।",
      "faq_question": "नकद और बिलिंग काउंटर स्वागत क्षेत्र में हो तो?",
      "faq_answer": "उसी स्वागत क्षेत्र में दोनों गतिविधियाँ अलग चिह्नित करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "server-room",
    "label_en": "Server room",
    "label_hi": "सर्वर कक्ष",
    "guidance_en": "Identify the established equipment space on the workplace plan.",
    "guidance_hi": "कार्यस्थल की योजना पर स्थापित उपकरणों के लिए निर्धारित स्थान पहचानें।",
    "remedy_en": "Maintain the equipment-location index and its associated records at the designated document location.",
    "remedy_hi": "निर्धारित दस्तावेज़ स्थान पर उपकरणों के स्थान की सूची और संबंधित अभिलेख रखें।",
    "detail_en": {
      "reason": "A dedicated IT room provides a location for installed computing infrastructure.",
      "observation": "Use the existing equipment plan to mark rack locations, room boundary and the designated service entry.",
      "mistake": "Marking every workstation computer as part of the server room.",
      "faq_question": "What if there is a small equipment cabinet instead?",
      "faq_answer": "Mark the installed cabinet's position as its own feature."
    },
    "detail_hi": {
      "reason": "समर्पित आईटी कक्ष स्थापित कंप्यूटिंग उपकरणों का स्थान होता है।",
      "observation": "वर्तमान उपकरण योजना से रैक, कक्ष की सीमा और निर्धारित सेवा प्रवेश चिह्नित करें।",
      "mistake": "हर कार्य डेस्क के कंप्यूटर को सर्वर कक्ष का हिस्सा मानना।",
      "faq_question": "छोटा उपकरण कैबिनेट हो तो?",
      "faq_answer": "स्थापित कैबिनेट की स्थिति को अलग सुविधा की तरह चिह्नित करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "pantry",
    "label_en": "Pantry",
    "label_hi": "पैंट्री",
    "guidance_en": "Show the space used for refreshments and food preparation.",
    "guidance_hi": "जलपान और भोजन तैयार करने के उपयोग वाले स्थान दिखाएँ।",
    "remedy_en": "Keep cups, supplies and light movable utensils organised around the current work surface.",
    "remedy_hi": "कप, सामग्री और हल्के चलायमान बर्तन मौजूदा कार्य सतह के आसपास व्यवस्थित रखें।",
    "detail_en": {
      "reason": "A pantry links everyday food and drink preparation with shared staff facilities.",
      "observation": "Mark the counter, sink, existing appliances, pantry entry and the route to any nearby seating.",
      "mistake": "Recording a beverage counter as a full cooking kitchen without identifying its actual use.",
      "faq_question": "How do I record a pantry inside a larger break area?",
      "faq_answer": "Mark its preparation zone and the seating zone separately."
    },
    "detail_hi": {
      "reason": "पैंट्री रोज़मर्रा के खाने-पीने की तैयारी को कर्मचारियों की साझा सुविधा से जोड़ती है।",
      "observation": "काउंटर, सिंक, स्थापित उपकरण, पैंट्री प्रवेश और पास में बैठने की जगह हो तो उसका मार्ग चिह्नित करें।",
      "mistake": "वास्तविक उपयोग पहचाने बिना पेय काउंटर को पूरी रसोई मान लेना।",
      "faq_question": "बड़े विश्राम क्षेत्र के अंदर पैंट्री कैसे दिखाएँ?",
      "faq_answer": "तैयारी का हिस्सा और बैठने का हिस्सा अलग चिह्नित करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "toilet",
    "label_en": "Washrooms",
    "label_hi": "शौचालय",
    "guidance_en": "Identify the washroom facilities used by staff and visitors.",
    "guidance_hi": "कर्मचारी और आगंतुक जिन शौचालयों का उपयोग करते हैं, उन्हें पहचानें।",
    "remedy_en": "Use clear existing signs and arrange movable amenities in their designated places.",
    "remedy_hi": "स्पष्ट मौजूदा संकेत रखें और चलायमान उपयोग का सामान निर्धारित जगह पर व्यवस्थित करें।",
    "detail_en": {
      "reason": "The route to these facilities is part of how occupants use the whole workplace.",
      "observation": "Locate the washroom entrance, facilities and the established route to it from staff or customer space.",
      "mistake": "Marking a shared washroom as inside a leased unit when it belongs to the common floor.",
      "faq_question": "Our washrooms are outside the leased area. How do I show them?",
      "faq_answer": "Use a separate common-floor plan and mark the route from your unit."
    },
    "detail_hi": {
      "reason": "इन सुविधाओं तक जाने का मार्ग भी पूरे कार्यस्थल के उपयोग का हिस्सा है।",
      "observation": "शौचालय का प्रवेश, सुविधाएँ और कर्मचारी या ग्राहक क्षेत्र से वहाँ पहुँचने का मौजूदा मार्ग दिखाएँ।",
      "mistake": "साझा मंज़िल के शौचालय को किराये की इकाई के भीतर दिखाना।",
      "faq_question": "शौचालय किराये के क्षेत्र से बाहर हों तो?",
      "faq_answer": "साझा मंज़िल की अलग योजना में उन्हें दिखाएँ और अपनी इकाई से मार्ग दर्ज करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "display",
    "label_en": "Showroom display",
    "label_hi": "प्रदर्शन क्षेत्र",
    "guidance_en": "Map where visitors can view the products and move between displays.",
    "guidance_hi": "ग्राहक सामान कहाँ देखते हैं और प्रदर्शित वस्तुओं के बीच कैसे चलते हैं, यह दिखाएँ।",
    "remedy_en": "Rotate lightweight display items within the existing fixtures and organise product labels for easy browsing.",
    "remedy_hi": "मौजूदा स्टैंड में हल्की उत्पाद सामग्री का क्रम बदलें और वस्तुओं के नाम आसानी से पढ़े जा सकें, ऐसी व्यवस्था रखें।",
    "detail_en": {
      "reason": "Display arrangement helps shoppers discover goods and understand the route through the space.",
      "observation": "Trace current shelves, display stands, storefront windows, visitor path and the points from which featured items can be seen.",
      "mistake": "Recording only the storefront window and leaving out the interior display zones.",
      "faq_question": "What if product displays change frequently?",
      "faq_answer": "Record the arrangement that is currently in use and update the plan when it changes."
    },
    "detail_hi": {
      "reason": "प्रदर्शन की व्यवस्था से ग्राहकों को सामान खोजने और स्थान में घूमने का मार्ग समझने में मदद मिलती है।",
      "observation": "मौजूदा शेल्फ, स्टैंड, सामने की खिड़कियाँ, ग्राहक मार्ग और प्रमुख वस्तुएँ दिखने के स्थान चिह्नित करें।",
      "mistake": "केवल सामने की खिड़की दर्ज करना और अंदर के प्रदर्शन क्षेत्र छोड़ देना।",
      "faq_question": "प्रदर्शन बार-बार बदलता हो तो?",
      "faq_answer": "वर्तमान व्यवस्था दर्ज करें और बदलाव पर योजना अद्यतन करें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "stockroom",
    "label_en": "Stockroom",
    "label_hi": "भंडार कक्ष",
    "guidance_en": "Identify the storage used to replenish the workplace or shop.",
    "guidance_hi": "कार्यालय या दुकान में सामान दोबारा उपलब्ध कराने वाले भंडार को पहचानें।",
    "remedy_en": "Label existing shelves and group frequently requested lightweight supplies by category.",
    "remedy_hi": "शेल्फ के नाम लिखें और अक्सर माँगी जाने वाली हल्की सामग्री श्रेणी के अनुसार रखें।",
    "detail_en": {
      "reason": "A stockroom supports the regular flow of supplies and merchandise to their places of use.",
      "observation": "Mark stockroom boundary, shelf groups, restocking point and the existing route to the sales or work area.",
      "mistake": "Using the showroom display marker to represent back-room stock too.",
      "faq_question": "Can a locked supply cupboard count as storage?",
      "faq_answer": "Yes. Record its location and intended use within the plan."
    },
    "detail_hi": {
      "reason": "भंडार से उपयोग की जगह तक सामग्री और वस्तुएँ नियमित रूप से पहुँचती हैं।",
      "observation": "भंडार की सीमा, शेल्फ समूह, नया माल रखने का बिंदु और बिक्री या कार्य क्षेत्र तक का वर्तमान रास्ता लिखें।",
      "mistake": "प्रदर्शन क्षेत्र के चिह्न से ही पीछे रखे माल के भंडार को दर्शाना।",
      "faq_question": "बंद सामग्री अलमारी को भंडारण मान सकते हैं?",
      "faq_answer": "हाँ। उसका स्थान और उपयोग योजना में लिखें।"
    }
  },
  {
    "property_type": "office",
    "space_type": "stairs",
    "label_en": "Staircase",
    "label_hi": "सीढ़ियाँ",
    "guidance_en": "Record the stair location and the floors it connects.",
    "guidance_hi": "सीढ़ियों का स्थान और उनसे जुड़ी मंज़िलें दर्ज करें।",
    "remedy_en": "Ensure the existing floor identification is readable and keep loose belongings in their designated storage.",
    "remedy_hi": "मौजूदा मंज़िल संकेत पढ़ने योग्य रखें और खुला सामान निर्धारित भंडारण में रखें।",
    "detail_en": {
      "reason": "Stairs link the different levels used by staff or customers.",
      "observation": "Mark the first and last points of the stair route, its footprint, intermediate landings and the floor numbers.",
      "mistake": "Describing a stair only by its direction of ascent.",
      "faq_question": "The stairs belong to the common building. What should I mark?",
      "faq_answer": "Show the shared stairs on the building plan and the route from your unit."
    },
    "detail_hi": {
      "reason": "सीढ़ियाँ कर्मचारी या ग्राहक द्वारा उपयोग किए जाने वाले अलग स्तरों को जोड़ती हैं।",
      "observation": "सीढ़ी के मार्ग का आरंभ और अंत, उसकी सीमा, बीच के पड़ाव और मंज़िल क्रमांक दिखाएँ।",
      "mistake": "सीढ़ी का वर्णन केवल चढ़ने की दिशा से करना।",
      "faq_question": "सीढ़ियाँ साझा भवन की हों तो क्या लिखें?",
      "faq_answer": "भवन की योजना पर साझा सीढ़ियाँ और अपनी इकाई से उनका मार्ग दिखाएँ।"
    }
  }
]$content$::jsonb)
    as t(property_type text,space_type text,label_en text,label_hi text,guidance_en text,guidance_hi text,remedy_en text,remedy_hi text,detail_en jsonb,detail_hi jsonb)
)
update public.vastu_area_catalog a set label_en=c.label_en,label_hi=c.label_hi,guidance_en=c.guidance_en,guidance_hi=c.guidance_hi,
  remedy_en=c.remedy_en,remedy_hi=c.remedy_hi,detail_en=c.detail_en,detail_hi=c.detail_hi
from approved_areas c where a.property_type=c.property_type and a.space_type=c.space_type;

with page_content as (
  select * from jsonb_to_recordset($content$[
  {
    "slug": "residential",
    "lang": "en",
    "title": "Residential Vastu — understand your home",
    "description": "Every home has its own shape, entrance and arrangement of rooms. Begin with the plan of the space you live in. Locate its principal directions, consider how your household uses each room, and explore the area guide before deciding what you would like to rearrange.",
    "sections": [
      {
        "title": "Reading a floor plan",
        "text": "",
        "items": [
          "Choose the boundary. For a flat, trace your own unit on the floor drawing. Mark the shared lift lobby, stairs, building gate and common areas separately. For an independent house or villa, record the plot outline and the outline of the building. A plot with a future building can have a site plan first and a separate house plan later.",
          "Find north. Look for the north arrow on a survey or architectural drawing. Confirm whether it indicates true north. If the plan lacks an arrow, compare its orientation with a measured direction at a clearly identifiable wall. Keep the drawing and bearing together. Repeat an uncertain reading away from large metal objects.",
          "Mark the middle. On a simple rectangle, intersect its diagonals. Use that mark as the reference for locating rooms. The traditional Brahmasthan is the central region represented in a planning grid. For an irregular dwelling, trace the entire usable outline and record the centre method you used. If the home has separated wings, preserve their outlines and seek clarification before choosing a single reference.",
          "Add the directions. With true north at the top, turn clockwise through north, northeast, east, southeast, south, southwest, west and northwest. Eight sectors cover 45° each. For a finer location description, sixteen sectors cover 22.5° each. The centre has no compass bearing.",
          "Identify each room. Outline the kitchen, bedrooms, living spaces, dining, worship area, study, storage, washrooms and other household areas. Note the room midpoint plus any part that extends across a sector boundary. In a large room with two uses, label both uses. Mark the direction a door faces separately from its position in the unit.",
          "Repeat for each floor. Use the same north reference, a labelled floor number and that floor's actual footprint. A balcony, terrace, shared staircase or courtyard can be documented separately from enclosed rooms."
        ]
      },
      {
        "title": "Room directions",
        "text": "Start with your actual room positions. The southeast cooking location and northeast worship location are familiar arrangements in traditional dwelling planning. If these areas already occupy another part of the home, you can make careful observations about their existing use. In the kitchen, record the cooking surface, water point and working area. For worship, locate the actual shelf or prayer space. Use the complete area guide to explore the living room, dining, bedrooms, study, storage, washrooms, stairs, balcony, water source, parking and centre.\n\nA north-facing entrance describes the direction a person faces when leaving the unit. Its position along the wall may be northwest, north or northeast relative to the middle. Record both details when using the checklist.",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "complete area guide",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "Worked example — a flat",
        "text": "Consider a rectangular flat, 12 m wide and 8 m deep, with north at the top of the drawing. Its midpoint sits 6 m from the left wall and 4 m from the top wall. A kitchen occupies part of the lower-right quadrant, and a worship nook occupies the upper-right area. Their midpoints lie southeast and northeast respectively. The front door sits toward the left end of the north wall; its position is northwest and its facing is north. The building gate is outside the unit and belongs to a larger plan.\n\nA living room stretching across the middle and west side can be recorded as spanning those areas. The same drawing can be used in the checklist by marking north, the flat boundary and the individual room locations.",
        "diagram": "residential-example",
        "diagram_alt": "Worked example — a flat"
      },
      {
        "title": "If your layout cannot change",
        "text": "In a rented or occupied home, start with the everyday arrangement of your furniture and storage. Make the entry easy to use, improve lighting for the tasks performed in each room, and keep the space you use for prayer or reading comfortable. Choose an arrangement that suits the people living there."
      },
      {
        "title": "Frequently asked questions",
        "text": "",
        "faq": [
          {
            "question": "Should I use the apartment gate or my flat door?",
            "answer": "Record both on their respective plans. For a room-level review, begin with the flat's own outline and door."
          },
          {
            "question": "What if a room covers two directions?",
            "answer": "Mark its entire footprint and the positions of important functions, such as a stove or bed. A single sector may describe the room only approximately."
          },
          {
            "question": "Can the middle of a home contain a corridor?",
            "answer": "Yes. Record the existing central region and how you move through it."
          },
          {
            "question": "How do I handle two floors?",
            "answer": "Make a separate labelled plan for each floor, using the same confirmed north reference."
          }
        ]
      }
    ]
  },
  {
    "slug": "residential",
    "lang": "hi",
    "title": "आवासीय वास्तु — अपने घर को समझें",
    "description": "हर घर का आकार, प्रवेश और कमरों का विन्यास अलग होता है। सबसे पहले उस स्थान की योजना देखें जहाँ आप रहते हैं। मुख्य दिशाएँ पहचानें, समझें कि परिवार के सदस्य हर कमरे का उपयोग कैसे करते हैं और सामान की व्यवस्था बदलने से पहले क्षेत्र मार्गदर्शिका देखें।",
    "sections": [
      {
        "title": "तल योजना पढ़ना",
        "text": "",
        "items": [
          "सीमा चुनें। फ्लैट की योजना पर अपनी इकाई की बाहरी सीमा बनाएँ। साझा लिफ्ट लॉबी, सीढ़ियाँ, भवन का मुख्य द्वार और साझा क्षेत्र अलग चिह्नित करें। स्वतंत्र मकान या विला में भूखंड और भवन की सीमाएँ अलग रखें। निर्माण प्रस्तावित हो तो पहले भूखंड की योजना और उसके बाद मकान की अलग योजना बन सकती है।",
          "उत्तर पहचानें। सर्वेक्षण या वास्तुचित्र में उत्तर का तीर देखें। पुष्टि करें कि वह भौगोलिक उत्तर बताता है। तीर न मिलने पर ऐसी दीवार की दिशा मापें जिसे चित्र पर आसानी से पहचाना जा सके। माप और योजना साथ रखें। बड़े धातु उपकरणों से दूर जाकर संदिग्ध माप दोहराएँ।",
          "मध्य चिह्नित करें। साधारण आयत में दोनों विकर्ण जहाँ मिलें, वहाँ मध्य बिंदु रखें। कमरों की स्थिति जानने के लिए इसे संदर्भ बनाएँ। पारंपरिक ब्रह्मस्थान नियोजन मंडल का मध्य क्षेत्र है। अनियमित घर में वास्तविक सीमा बनाएँ और मध्य निर्धारित करने की विधि लिखें। अलग हिस्सों वाले भवन में प्रत्येक हिस्से की सीमा रखें और एक साझा मध्य चुनने से पहले स्थिति स्पष्ट करें।",
          "दिशाएँ जोड़ें। भौगोलिक उत्तर को ऊपर रखकर घड़ी की दिशा में उत्तर, उत्तर-पूर्व, पूर्व, दक्षिण-पूर्व, दक्षिण, दक्षिण-पश्चिम, पश्चिम और उत्तर-पश्चिम पहचानें। आठ दिशा क्षेत्रों में प्रत्येक 45° का होता है। अधिक सटीक स्थान बताने के लिए 16 क्षेत्रों में प्रत्येक 22.5° का होता है। मध्य बिंदु की कोई कंपास दिशा नहीं होती।",
          "हर कक्ष पहचानें। रसोई, शयनकक्ष, बैठक, भोजन कक्ष, पूजा स्थल, अध्ययन, भंडार, शौचालय और अन्य हिस्सों की सीमा बनाएं। कक्ष का मध्य और एक से अधिक दिशा क्षेत्रों में आने वाला भाग दर्ज करें। एक ही कमरे के अलग उपयोग हों तो दोनों के स्थान लिखें। दरवाज़े का मुख और उसका स्थान अलग-अलग दर्ज करें।",
          "हर मंज़िल पर दोहराएँ। उत्तर का वही संदर्भ रखें, मंज़िल का नाम लिखें और उसकी वास्तविक सीमा चिह्नित करें। बालकनी, छत, साझा सीढ़ी और आँगन को बंद कमरों से अलग दर्ज किया जा सकता है।"
        ]
      },
      {
        "title": "कमरों की दिशाएँ",
        "text": "सबसे पहले कमरों की वास्तविक स्थिति देखें। पारंपरिक आवासीय नियोजन में दक्षिण-पूर्व में रसोई और उत्तर-पूर्व में पूजा स्थल के विन्यास का प्रचलन मिलता है। यदि ये स्थान घर के किसी और हिस्से में हैं, तो उनके वर्तमान उपयोग को ध्यान से देखें। रसोई में चूल्हा, पानी का स्थान और काम करने की जगह दर्ज करें। पूजा के लिए वास्तविक चौकी, शेल्फ या पूजा कक्ष चिह्नित करें। बैठक, भोजन, शयन, अध्ययन, भंडार, शौचालय, सीढ़ी, बालकनी, जल स्रोत, पार्किंग और मध्य क्षेत्र की जानकारी पूरी क्षेत्र मार्गदर्शिका में देखें।\n\nउत्तरमुखी प्रवेश का अर्थ है कि घर से बाहर जाते समय व्यक्ति उत्तर की ओर मुख करता है। मध्य के सापेक्ष उसी द्वार की स्थिति उत्तर-पश्चिम, उत्तर या उत्तर-पूर्व हो सकती है। जाँच सूची में दोनों बातें दर्ज करें।",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "पूरी क्षेत्र मार्गदर्शिका",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "उदाहरण — एक फ्लैट",
        "text": "12 मीटर चौड़े और 8 मीटर गहरे आयताकार फ्लैट की कल्पना करें, जहाँ चित्र के ऊपर उत्तर है। इसका मध्य बाईं दीवार से 6 मीटर और ऊपर की दीवार से 4 मीटर दूर है। रसोई निचले दाएँ हिस्से में और पूजा का छोटा स्थान ऊपरी दाएँ हिस्से में है। इनके मध्य क्रमशः दक्षिण-पूर्व और उत्तर-पूर्व में हैं। मुख्य दरवाज़ा उत्तर की दीवार के बाएँ छोर के पास है, इसलिए उसका स्थान उत्तर-पश्चिम और मुख उत्तर है। भवन का मुख्य द्वार फ्लैट से बाहर है और बड़ी योजना में आता है।\n\nमध्य से पश्चिम की ओर फैली बैठक को दोनों क्षेत्रों में फैले कक्ष के रूप में दर्ज किया जा सकता है। जाँच सूची में उत्तर, फ्लैट की सीमा और कमरे चिह्नित करके इसी चित्र का उपयोग करें।",
        "diagram": "residential-example",
        "diagram_alt": "उदाहरण — एक फ्लैट"
      },
      {
        "title": "यदि विन्यास बदलना संभव न हो",
        "text": "किराये के या बसे हुए घर में रोज़मर्रा के फर्नीचर और सामान की व्यवस्था से शुरुआत करें। प्रवेश की जगह उपयोग में आसान रखें, काम के अनुसार रोशनी व्यवस्थित करें और पूजा या पढ़ने के स्थान को सुविधाजनक बनाएँ। परिवार की ज़रूरतों के हिसाब से व्यवस्था चुनें।"
      },
      {
        "title": "अक्सर पूछे जाने वाले प्रश्न",
        "text": "",
        "faq": [
          {
            "question": "भवन का मुख्य द्वार लें या फ्लैट का दरवाज़ा?",
            "answer": "दोनों को उनकी संबंधित योजनाओं में दर्ज करें। कमरों की समीक्षा के लिए फ्लैट की सीमा और उसका दरवाज़ा पहले लें।"
          },
          {
            "question": "यदि कमरा दो दिशाओं में फैला हो तो क्या करें?",
            "answer": "उसकी पूरी सीमा और चूल्हे या पलंग जैसे उपयोग बिंदु लिखें। एक ही क्षेत्र से कमरे का केवल अनुमानित वर्णन हो सकता है।"
          },
          {
            "question": "क्या घर के मध्य में गलियारा हो सकता है?",
            "answer": "हाँ। वर्तमान मध्य क्षेत्र और वहाँ से आने-जाने की व्यवस्था दर्ज करें।"
          },
          {
            "question": "दो मंज़िलें कैसे दर्ज करें?",
            "answer": "प्रत्येक मंज़िल की अलग नामांकित योजना बनाएँ और उत्तर का वही पुष्ट संदर्भ रखें।"
          }
        ]
      }
    ]
  },
  {
    "slug": "industrial",
    "lang": "en",
    "title": "Industrial Vastu — understand your factory or warehouse",
    "description": "The way a factory or warehouse operates is visible in its layout. A useful review starts with the site boundary, actual workflow, vehicle movement, people and installed services. Mark these accurately so you can understand the relationship between each area and the wider property.",
    "sections": [
      {
        "title": "Reading a factory or warehouse site plan",
        "text": "",
        "items": [
          "Separate the site and buildings. Identify the boundary on your site drawing. Record each production shed, warehouse, administration block and auxiliary structure separately. Use the overall site middle for site-level locations and each building's own reference for internal areas.",
          "Orient the drawing. Confirm the survey north arrow or your measured true-north bearing. If the image is rotated, use the direction arrow as the reference for the overlay. Document uncertain orientation before drawing sectors.",
          "Map entry and circulation. Record the main gate, staff entry, freight access, parking and security points. Use arrows to distinguish the current material route from employee and visitor routes.",
          "Map production and storage. Label each production activity, machinery, raw material zone, work in progress, finished stock, packing and dispatch. Mark separate loading bays. Where a hall occupies several sectors, record its extent as well as the midpoint of a named activity.",
          "Map services and future areas. Mark existing boiler, generator, electrical equipment, utility and effluent areas, canteen and washrooms. If a future extension is under consideration, draw it as a separate proposed area. Identify what part of the plot is available and what is already occupied.",
          "Use the eight- or sixteen-sector overlay. Record the location of each activity rather than applying a single direction to an entire plant. A sector is a location label. Review each activity using its practical observation and the actual workflow."
        ]
      },
      {
        "title": "Industrial area directions",
        "text": "A factory has many different functions within the same boundary. The direction of a gate, a boiler's position and the reach of a production line should each be recorded separately. Identify raw material receipt, storage, machinery and dispatch in operational sequence. Distinguish the location of administration and staff facilities from production and service areas. The detailed area guide includes each of these functions, with practical checks you can apply to your own site.",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "detailed area guide",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "Worked example — a small factory",
        "text": "Imagine a rectangular plot 48 m wide and 32 m deep, with north at the top. The reference centre is 24 m from the left and 16 m from the top. A gate near the upper-right part of the boundary has a northeast location. A generator shed near the lower-right part is southeast. The administration office near the upper-left is northwest. The production hall stretches through more than one sector, so its actual outline and each machine group need separate labels.\n\nAn arrow from receiving to the material store, through production and onward to packing and dispatch shows how goods move. A dashed outline marks a proposed extension. These locations and routes describe the example site.",
        "diagram": "industrial-example",
        "diagram_alt": "Worked example — a small factory"
      },
      {
        "title": "If your layout cannot change",
        "text": "Keep your current plant accurately documented. Update the location labels and inventories, organize records at the existing desks and keep the designated access areas usable. Use the floor-plan checklist to review what is already present and note the improvements suitable for your operation."
      },
      {
        "title": "Frequently asked questions",
        "text": "",
        "faq": [
          {
            "question": "Which plan is suitable for a factory?",
            "answer": "Begin with the complete plot and building plan. Use a separate detailed floor drawing to locate individual operations and equipment."
          },
          {
            "question": "What if machinery occupies several sectors?",
            "answer": "Record the footprint of the relevant equipment group or process and mark the individual activities separately where feasible."
          },
          {
            "question": "How do I show a future warehouse?",
            "answer": "Add an outline on a separate proposed layer so it is distinguished from the existing buildings."
          },
          {
            "question": "Can I review a leased warehouse?",
            "answer": "Yes. Use the leased unit's boundary and mark shared access, loading areas and facilities on the larger site plan."
          }
        ]
      }
    ]
  },
  {
    "slug": "industrial",
    "lang": "hi",
    "title": "औद्योगिक वास्तु — अपने कारखाने या गोदाम को समझें",
    "description": "किसी कारखाने या गोदाम के काम करने का तरीका उसके विन्यास से समझा जा सकता है। उपयोगी समीक्षा की शुरुआत स्थल की सीमा, वास्तविक कार्यप्रवाह, वाहनों और लोगों की आवाजाही तथा स्थापित सेवाओं से करें। इन्हें सही-सही चिह्नित करें ताकि प्रत्येक क्षेत्र का पूरी संपत्ति से संबंध समझ सकें।",
    "sections": [
      {
        "title": "कारखाने या गोदाम की स्थल योजना पढ़ना",
        "text": "",
        "items": [
          "स्थल और भवन अलग करें। स्थल योजना पर भूखंड की सीमा पहचानें। हर उत्पादन शेड, गोदाम, प्रशासनिक भवन और सहायक ढाँचे को अलग दर्ज करें। स्थल के क्षेत्र जानने के लिए पूरे भूखंड का मध्य लें और भवन के अंदर की स्थिति के लिए उस भवन का अपना संदर्भ रखें।",
          "योजना की दिशा तय करें। सर्वेक्षण में दिए उत्तर के तीर या भौगोलिक उत्तर से मापे कोण की पुष्टि करें। चित्र घूमा हुआ हो तो दिशा मंडल लगाने के लिए उत्तर के तीर को आधार बनाएँ। अस्पष्ट दिशा को क्षेत्र बनाने से पहले दर्ज करें।",
          "प्रवेश और आवाजाही दिखाएँ। मुख्य द्वार, कर्मचारी प्रवेश, मालवाहक प्रवेश, पार्किंग और सुरक्षा स्थल चिह्नित करें। तीरों से माल का वर्तमान मार्ग और कर्मचारी तथा आगंतुकों के मार्ग अलग दिखाएँ।",
          "उत्पादन और भंडारण दर्ज करें। हर उत्पादन क्रिया, मशीन, कच्चा माल, प्रक्रियाधीन माल, तैयार माल, पैकिंग और प्रेषण का स्थान लिखें। लोडिंग क्षेत्र अलग दिखाएँ। यदि हॉल कई दिशा क्षेत्रों में फैला हो तो उसकी सीमा और प्रत्येक नामांकित गतिविधि का मध्य चिह्नित करें।",
          "सेवाएँ और भविष्य के क्षेत्र दर्ज करें। स्थापित बॉयलर, जनरेटर, विद्युत उपकरण, अन्य उपयोगिताएँ, अपशिष्ट जल क्षेत्र, कैंटीन और शौचालय दिखाएँ। यदि विस्तार प्रस्तावित है तो उसे अलग प्रस्तावित क्षेत्र की तरह चिह्नित करें। भूखंड का उपलब्ध और वर्तमान उपयोग वाला भाग अलग पहचानें।",
          "आठ या सोलह दिशा क्षेत्र लगाएँ। पूरी इकाई को एक दिशा देने के बजाय हर गतिविधि का स्थान दर्ज करें। दिशा क्षेत्र स्थान बताने का साधन है। हर क्षेत्र की व्यावहारिक बातों को वास्तविक कार्यप्रवाह के साथ देखें।"
        ]
      },
      {
        "title": "औद्योगिक क्षेत्रों की दिशाएँ",
        "text": "एक ही औद्योगिक सीमा के भीतर अनेक काम होते हैं। द्वार की दिशा, बॉयलर की स्थिति और उत्पादन लाइन का विस्तार अलग-अलग दर्ज करें। कच्चे माल की प्राप्ति, भंडारण, मशीन और प्रेषण को कार्य के क्रम में पहचानें। प्रशासन तथा कर्मचारियों की सुविधाओं का स्थान उत्पादन और सेवाओं के क्षेत्रों से अलग रखें। विस्तृत क्षेत्र मार्गदर्शिका में हर कार्य के लिए ऐसी व्यावहारिक बातें मिलेंगी जिन्हें अपने स्थल पर देखा जा सकता है।",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "विस्तृत क्षेत्र मार्गदर्शिका",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "उदाहरण — एक छोटा कारखाना",
        "text": "48 मीटर चौड़े और 32 मीटर गहरे आयताकार भूखंड की कल्पना करें, जिसमें चित्र के ऊपर उत्तर है। संदर्भ मध्य बाईं तरफ से 24 मीटर और ऊपर से 16 मीटर दूर है। सीमा के ऊपरी दाएँ भाग में द्वार उत्तर-पूर्व में है। निचले दाएँ भाग में जनरेटर शेड दक्षिण-पूर्व में है। ऊपरी बाएँ हिस्से का प्रशासनिक कार्यालय उत्तर-पश्चिम में है। उत्पादन हॉल एक से अधिक दिशा क्षेत्रों में फैला हुआ है, इसलिए उसकी वास्तविक सीमा और मशीन समूहों के नाम अलग लिखें।\n\nमाल प्राप्ति से भंडार, उत्पादन, पैकिंग और प्रेषण तक के तीर माल की आवाजाही दिखाते हैं। प्रस्तावित विस्तार को टूटी रेखा की सीमा से दिखाया गया है। ये स्थान और मार्ग उदाहरण स्थल का वर्णन करते हैं।",
        "diagram": "industrial-example",
        "diagram_alt": "उदाहरण — एक छोटा कारखाना"
      },
      {
        "title": "यदि विन्यास बदलना संभव न हो",
        "text": "वर्तमान संयंत्र का सही विवरण रखें। स्थान के लेबल और माल सूची अद्यतन करें, मौजूद डेस्क पर अभिलेख व्यवस्थित करें और निर्धारित पहुँच वाले क्षेत्रों को उपयोग के लिए उपलब्ध रखें। तल योजना की जाँच सूची से मौजूदा व्यवस्था समझें और अपने काम के अनुकूल सुधार दर्ज करें।"
      },
      {
        "title": "अक्सर पूछे जाने वाले प्रश्न",
        "text": "",
        "faq": [
          {
            "question": "कारखाने के लिए कौन-सी योजना लें?",
            "answer": "पूरे भूखंड और भवन की योजना से शुरुआत करें। अलग काम और उपकरण चिह्नित करने के लिए विस्तृत तल चित्र लें।"
          },
          {
            "question": "यदि मशीनें कई क्षेत्रों में फैली हों तो क्या करें?",
            "answer": "संबंधित मशीन समूह या प्रक्रिया की पूरी सीमा दर्ज करें और जहाँ संभव हो गतिविधियाँ अलग दिखाएँ।"
          },
          {
            "question": "भविष्य का गोदाम कैसे दिखाएँ?",
            "answer": "प्रस्तावित परत पर उसकी अलग सीमा बनाएँ, ताकि वह वर्तमान भवनों से आसानी से पहचाना जाए।"
          },
          {
            "question": "क्या किराये के गोदाम की समीक्षा कर सकते हैं?",
            "answer": "हाँ। किराये की इकाई की सीमा लें और साझा प्रवेश, लोडिंग क्षेत्र तथा सुविधाएँ बड़ी स्थल योजना पर दिखाएँ।"
          }
        ]
      }
    ]
  },
  {
    "slug": "office",
    "lang": "en",
    "title": "Office & Shop Vastu — understand your workplace",
    "description": "Offices and shops bring together staff, visitors, transactions and everyday services. Review the actual space your business occupies, the location of each activity and the details of the furniture arrangement. A clear plan helps you identify useful improvements for the workplace.",
    "sections": [
      {
        "title": "Reading an office or shop plan",
        "text": "",
        "items": [
          "Identify the occupied space. Trace your own unit or the floor assigned to your business. Record common corridors, building entrances and shared facilities separately. For a shop, distinguish its storefront from the wider premises.",
          "Confirm the direction. Check the building plan's north reference and align your unit drawing. A glass entrance, storefront or corridor may face a different direction from a building gate; record the orientation of each separately.",
          "Draw the reference centre and sectors. Use the footprint of the workplace at the relevant level. Mark the centre, north and eight compass sectors. Add sixteen if you need a more detailed position. If the unit is irregular, document its outline and centre method.",
          "Map activity zones. Label entrance, reception, reception seating, owner or MD cabin, the cash or accounts area, workstations and meeting space. Mark display fixtures, customer service zone and stockroom where relevant.",
          "Mark actual arrangements. Draw desk and seat locations with a separate arrow indicating the direction employees face. Include customer queues, walking paths, windows and reflections where you can see them.",
          "Add supporting functions. Map pantry, washrooms, server room and stairs. Use individual floor plans for each level and identify which facilities are shared."
        ]
      },
      {
        "title": "Area directions",
        "text": "The location of a reception counter, the direction a person faces while working and the entrance's facing are distinct details. For a shop, record where visitors enter, how they browse, where transactions take place and how stock travels from storage to display. For an office, record workstations, private rooms and shared services. The area guide will help you explore each workplace function with a focused observation and an arrangement option.",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "area guide",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "Worked example — office and showroom",
        "text": "Take a 14 m by 10 m unit with north at the top. The reference centre is 7 m from the left and 5 m from the top. A reception counter in the upper-right has a northeast location, while a stockroom in the lower-left lies southwest. A cash desk in the lower-right lies southeast even if the seated employee faces north. Mark the storefront entrance and walking route on the unit plan. A separate common-building entrance is recorded on the larger building plan.\n\nUse the checklist to mark the three activities on the drawing and locate any area crossing a sector boundary. The example shows how actual position and facing can be recorded together.",
        "diagram": "office-example",
        "diagram_alt": "Worked example — office and showroom"
      },
      {
        "title": "If your layout cannot change",
        "text": "Work with the arrangement you have. Adjust movable seating, desk accessories, display items and task lighting where suitable. Organize frequently used supplies and make the route between entrance, work areas and customer service easy to follow."
      },
      {
        "title": "Frequently asked questions",
        "text": "",
        "faq": [
          {
            "question": "Does the way a desk faces determine its room direction?",
            "answer": "No. Mark the desk facing as an arrow and the room's location from the plan centre as a separate detail."
          },
          {
            "question": "What if the cash counter and reception share one space?",
            "answer": "Mark the two activity points within the same room."
          },
          {
            "question": "Should I include a common washroom or lift lobby?",
            "answer": "Put shared facilities on the larger building plan. Mark their access from your unit too."
          },
          {
            "question": "Can a showroom and office use the same tool?",
            "answer": "Yes. Select the Office & Shop property type, then mark the areas actually used by your workplace."
          }
        ]
      }
    ]
  },
  {
    "slug": "office",
    "lang": "hi",
    "title": "कार्यालय एवं दुकान का वास्तु — अपने कार्यस्थल को समझें",
    "description": "कार्यालय और दुकान में कर्मचारी, आगंतुक, लेन-देन और रोज़मर्रा की सुविधाएँ एक साथ होती हैं। अपने व्यवसाय के उपयोग वाले वास्तविक स्थान, हर गतिविधि की स्थिति और फर्नीचर की व्यवस्था को देखें। स्पष्ट योजना से कार्यस्थल में उपयोगी सुधार पहचानना आसान होता है।",
    "sections": [
      {
        "title": "कार्यालय या दुकान की योजना पढ़ना",
        "text": "",
        "items": [
          "उपयोग वाला स्थान पहचानें। अपनी इकाई या व्यवसाय के लिए निर्धारित मंज़िल की सीमा बनाएँ। साझा गलियारे, भवन के प्रवेश और साझा सुविधाएँ अलग दर्ज करें। दुकान के सामने वाले प्रवेश को पूरे परिसर से अलग पहचानें।",
          "दिशा की पुष्टि करें। भवन की योजना में उत्तर का संदर्भ देखें और अपनी इकाई के चित्र को उसके अनुसार रखें। काँच का प्रवेश, दुकान का सामने वाला भाग या गलियारा भवन के द्वार से अलग दिशा में हो सकता है। प्रत्येक की दिशा अलग लिखें।",
          "मध्य और दिशा क्षेत्र बनाएँ। संबंधित मंज़िल में कार्यस्थल की वास्तविक सीमा लें। मध्य, उत्तर और आठ दिशा क्षेत्र चिह्नित करें। अधिक सटीक स्थान चाहिए तो सोलह दिशा क्षेत्र जोड़ें। अनियमित इकाई की पूरी सीमा और मध्य तय करने की विधि लिखें।",
          "गतिविधि क्षेत्र चिह्नित करें। प्रवेश, स्वागत कक्ष, प्रतीक्षा की सीटें, स्वामी या प्रबंध निदेशक का कक्ष, नकद या लेखा क्षेत्र, कार्य डेस्क और बैठक कक्ष दिखाएँ। जहाँ ज़रूरी हो प्रदर्शनी, ग्राहक सेवा और भंडार के स्थान लिखें।",
          "वास्तविक व्यवस्था दर्ज करें। डेस्क और सीटों की स्थिति दिखाएँ। अलग तीर से कर्मचारियों के मुख की दिशा लिखें। ग्राहक की कतार, आने-जाने के मार्ग, खिड़कियाँ और पड़ने वाले प्रतिबिंब भी दर्ज करें।",
          "सहायक सुविधाएँ जोड़ें। पैंट्री, शौचालय, सर्वर कक्ष और सीढ़ियाँ चिह्नित करें। प्रत्येक मंज़िल की अलग योजना बनाएँ और साझा सुविधाएँ पहचानें।"
        ]
      },
      {
        "title": "कार्यस्थल की दिशाएँ",
        "text": "स्वागत काउंटर की स्थिति, काम करते समय व्यक्ति के मुख की दिशा और प्रवेश का मुख तीन अलग बातें हैं। दुकान में आगंतुकों के आने, सामान देखने, भुगतान करने और भंडार से सामान प्रदर्शन तक पहुँचाने का मार्ग दर्ज करें। कार्यालय में कार्य डेस्क, निजी कक्ष और साझा सुविधाएँ लिखें। क्षेत्र मार्गदर्शिका में हर कार्यस्थल की खास व्यावहारिक बातें और व्यवस्था के विकल्प मिलेंगे।",
        "href": "/vastu/room-guide/",
        "links": [
          {
            "label": "क्षेत्र मार्गदर्शिका",
            "href": "/vastu/room-guide/"
          }
        ]
      },
      {
        "title": "उदाहरण — कार्यालय और शोरूम",
        "text": "14 मीटर चौड़ी और 10 मीटर गहरी इकाई लें, जिसके चित्र के ऊपर उत्तर है। संदर्भ मध्य बाईं तरफ से 7 मीटर और ऊपर से 5 मीटर दूर है। ऊपरी दाएँ हिस्से का स्वागत काउंटर उत्तर-पूर्व में और निचले बाएँ हिस्से का भंडार दक्षिण-पश्चिम में है। निचले दाएँ भाग की नकद डेस्क दक्षिण-पूर्व में है, भले कर्मचारी उत्तर की ओर मुख करके बैठता हो। इकाई की योजना में दुकान का प्रवेश तथा चलने का रास्ता दिखाएँ। भवन का साझा प्रवेश बड़ी भवन योजना पर अलग दर्ज करें।\n\nजाँच सूची से इन तीन गतिविधियों को चित्र पर चिह्नित करें और ऐसा कोई क्षेत्र पहचानें जो एक से अधिक दिशा क्षेत्रों में फैला है। यह उदाहरण वास्तविक स्थान और मुख की दिशा साथ दर्ज करने की विधि दिखाता है।",
        "diagram": "office-example",
        "diagram_alt": "उदाहरण — कार्यालय और शोरूम"
      },
      {
        "title": "यदि विन्यास बदलना संभव न हो",
        "text": "मौजूदा व्यवस्था से शुरुआत करें। जहाँ उचित हो चलायमान सीटें, डेस्क की छोटी वस्तुएँ, प्रदर्शन की सामग्री और काम की रोशनी व्यवस्थित करें। नियमित उपयोग वाले सामान को क्रम से रखें और प्रवेश से काम या ग्राहक सेवा तक का मार्ग समझने में आसान बनाएँ।"
      },
      {
        "title": "अक्सर पूछे जाने वाले प्रश्न",
        "text": "",
        "faq": [
          {
            "question": "क्या डेस्क का मुख कमरे की दिशा तय करता है?",
            "answer": "डेस्क के मुख के लिए अलग तीर और योजना के मध्य से कमरे का स्थान अलग दर्ज करें।"
          },
          {
            "question": "यदि नकद काउंटर और स्वागत एक जगह हों तो?",
            "answer": "उसी कमरे में दोनों गतिविधियों के स्थान चिह्नित करें।"
          },
          {
            "question": "क्या साझा शौचालय या लिफ्ट लॉबी शामिल करें?",
            "answer": "साझा सुविधाओं को बड़ी भवन योजना में दिखाएँ और अपनी इकाई से वहाँ तक का रास्ता भी लिखें।"
          },
          {
            "question": "क्या शोरूम और कार्यालय दोनों यही उपकरण इस्तेमाल कर सकते हैं?",
            "answer": "हाँ। कार्यालय एवं दुकान प्रकार चुनें और अपने कार्यस्थल में मौजूद हिस्सों को चिह्नित करें।"
          }
        ]
      }
    ]
  },
  {
    "slug": "learn",
    "lang": "en",
    "title": "Learn Vastu through your own floor plan",
    "description": "Vastu has a long tradition of describing a place through its orientation, its divisions and the activities that take place within it. A simple drawing of your own property makes these ideas easier to explore. Begin by finding north, marking the boundary and understanding how the centre relates to the directions. You can then identify your rooms, work areas or other activities.",
    "sections": [
      {
        "title": "Vastu Purusha Mandala",
        "text": "A mandala is a diagram that gives order to a space. In traditional architectural planning, a square may be divided into smaller squares, with each part assigned a place in a symbolic arrangement. The Vastu Purusha represents the site as a whole. The diagram relates the middle, the perimeter and the principal directions to this idea.\n\nClassical planning traditions use different sizes of grids. An eight-by-eight design contains 64 small cells. A nine-by-nine design contains 81. The appropriate design depends on the intended building and tradition. A grid helps one describe the relationship between the parts of a plan and consider the site in a systematic way.",
        "diagram": "mandala",
        "diagram_alt": "Vastu Purusha Mandala — वास्तु पुरुष मंडल",
        "faq": [
          {
            "question": "Does a 64-cell diagram have the same central region as an 81-cell diagram?",
            "answer": "The two have different central divisions. Each should be read with its own geometry."
          }
        ],
        "items": [
          "Sketch a rectangle, mark north and its middle, and add a simple grid. Identify what is actually present in each part."
        ]
      },
      {
        "title": "Brahmasthan",
        "text": "Brahmasthan refers to the middle region of a traditional planning diagram, associated with Brahma. In an eight-by-eight grid it can be shown by the central four cells. In a nine-by-nine grid the central nine form a larger square. The centre helps relate surrounding parts to an overall orientation.\n\nIn a rectangular property plan, the intersection of the diagonals provides a geometric reference point. The central region may contain an existing corridor, seating, an open court or another function. Mark that use on the drawing. If the property has an irregular outline, document the reference you choose so that you can interpret the surrounding directions consistently.",
        "diagram": "centre",
        "diagram_alt": "Brahmasthan — ब्रह्मस्थान",
        "faq": [
          {
            "question": "Is Brahmasthan a ninth compass direction?",
            "answer": "It is the central region from which surrounding locations can be described."
          }
        ],
        "items": [
          "Draw both diagonals on a copy of your rectangular plan. Note what occupies the central region and trace the paths through it."
        ]
      },
      {
        "title": "Eight directions and sixteen bearings",
        "text": "The four main directions are north, east, south and west. Between them lie northeast, southeast, southwest and northwest. These eight directions are useful when describing the position of an activity within a property.\n\nFor a more precise compass description, you can divide the complete circle into sixteen sectors. The diagram gives names such as north-northeast and east-southeast to narrower angles. Each sector of the eight-direction rose covers 45°, while each of the sixteen-direction rose covers 22.5°. A room's midpoint may lie in one sector, while its larger footprint extends into neighbouring ones.",
        "diagram": "zones8-16",
        "diagram_alt": "Eight directions and sixteen bearings — आठ दिशाएँ और सोलह दिशा क्षेत्र",
        "faq": [
          {
            "question": "When should I use sixteen directions?",
            "answer": "Use them when you need finer position information. Eight directions are simpler when a broad location is sufficient."
          }
        ],
        "items": [
          "Place a compass rose over a plan with confirmed north. Mark a point near a sector boundary and observe how changing the measured angle affects its label."
        ]
      },
      {
        "title": "Five elements",
        "text": "Indian traditional thought uses five elements to describe aspects of the natural world: earth, water, fire, air and space. Earth suggests ground and materials; water relates to the use and movement of water; fire points to heat and light; air reminds us of movement and ventilation; space reminds us of the relationships between different parts of a place.\n\nIn the context of Vastu, these ideas can be a useful way to reflect on how a building is used. Traditional domestic planning describes a southeast cooking area, a placement commonly understood through the symbolism of fire. A present-day plan can record its ground and surfaces, water points, cooking facilities, windows and areas used for movement. Understanding these functions is a useful starting point.",
        "diagram": "elements",
        "diagram_alt": "Five elements — पंचतत्त्व",
        "faq": [
          {
            "question": "Must I use coloured objects to represent all five elements?",
            "answer": "You can use the five ideas as a way to observe your existing space. Colours can be chosen to suit the room and its use."
          }
        ],
        "items": [
          "Mark five kinds of features on the plan, using different symbols for ground, water, heat, openings and open or occupied space."
        ]
      },
      {
        "title": "Entrances and facing",
        "text": "An entrance has more than one directional detail. Its facing describes the direction toward which an opening leads when you step outward. Its location describes where the doorway lies relative to the centre of the property. Traditional building diagrams pay attention to the placement of openings along the perimeter. This helps explain why two doors facing the same direction may occupy different positions.\n\nFor a flat, begin with the unit entrance. For a factory, mark the site gate and the building doors separately. For a shop in a larger complex, show both the unit's storefront and the common entry to the complex.",
        "diagram": "entrance",
        "diagram_alt": "Entrances and facing — प्रवेश और मुख की दिशा",
        "faq": [
          {
            "question": "Is a north-facing door always at the middle of the north sector?",
            "answer": "Its location depends on where it is placed along the edge."
          }
        ],
        "items": [
          "On a plan with north along the top, place two outward arrows on the north edge, one near each corner. Their facing is the same, but their positions are different."
        ]
      },
      {
        "title": "Plot shapes",
        "text": "Traditional site planning pays close attention to the outline of a property. Simple square and rectangular forms make it straightforward to describe the middle and arrange a grid. Modern buildings can have setbacks, projections, irregular boundaries and separate wings.\n\nFor an existing property, trace the real outline. Keep a site plan and a building plan when the boundaries differ. If an L-shaped property or separate wings make the centre ambiguous, record the method used and keep each relevant area labelled. For a plan that crosses several sectors, describe the regions occupied.",
        "diagram": "plot",
        "diagram_alt": "Plot shapes — भूखंड के आकार",
        "faq": [
          {
            "question": "Can I use the rectangular centre for every irregular property?",
            "answer": "The shape and the scope need attention first. Record how the reference point is chosen."
          }
        ],
        "items": [
          "Draw a rectangle and an L-shaped property with the same external width. Compare where the usable area falls and identify the separate wings."
        ]
      },
      {
        "title": "Finding north",
        "text": "A floor-plan review starts with the north reference. If your architectural or survey drawing includes an arrow, check what it represents. Geographic north provides a stable bearing reference. A magnetic compass follows the magnetic field at its location, so its reading may differ from geographic north.\n\nA magnetic reading can be converted by adding the signed local magnetic declination and expressing the result between 0° and 360°. For example, a magnetic bearing of 40° and a declination of +3° give a true bearing of 43°. A phone may already apply a correction. Check its reference before using the value. Large metal objects can make readings inconsistent, so use repeated measurements and record uncertainties.",
        "diagram": "north",
        "diagram_alt": "Finding north — उत्तर कैसे पहचानें",
        "faq": [
          {
            "question": "Is the top of every printed floor plan north?",
            "answer": "Look for the drawing's direction arrow or establish the orientation from a known wall."
          }
        ],
        "items": [
          "Find a wall on the drawing and in the property. Compare its orientation with the north arrow. Rotate your compass overlay to match that reference."
        ]
      },
      {
        "title": "Reading a floor plan",
        "text": "Start with a plan of the space you want to review. It may be a professional drawing, a clear sketch or an image showing the boundaries and room labels. Identify its north reference and the correct footprint. Then mark the middle and the directions.\n\nLabel the part of the plan where each activity takes place. For your home, this may be a kitchen or a bedroom. For a factory, it may be a storage or dispatch area. For an office, it may be a reception or workspace. Mark the actual area, plus the points you wish to compare. Distinguish facing from position and note any area that crosses more than one sector.\n\nUse the Space checklist to record your plan. Explore the separate property guides for a worked example before entering your own information.",
        "diagram": "reading-plan",
        "diagram_alt": "Reading a floor plan — तल योजना समझें",
        "faq": [
          {
            "question": "Can I use a photographed paper plan?",
            "answer": "Yes. A clear image with a confirmed boundary and direction provides the information needed to mark locations manually."
          }
        ],
        "href": "/vastu/tools/checklist/",
        "links": [
          {
            "label": "Space checklist",
            "href": "/vastu/tools/checklist/"
          }
        ]
      },
      {
        "title": "Explore traditional texts",
        "text": "Explore the building, planning and settlement ideas associated with these works.",
        "links": [
          {
            "label": "Brihat Samhita",
            "href": "/vastu/learn-brihat-samhita/"
          },
          {
            "label": "Manasara",
            "href": "/vastu/learn-manasara/"
          },
          {
            "label": "Agni Purana",
            "href": "/vastu/learn-agni-purana/"
          }
        ]
      },
      {
        "title": "Griha Pravesh Muhurat",
        "text": "Use the Muhurat finder for a house-entry event.",
        "href": "/muhurat/?event=griha_pravesh#finder-h"
      }
    ]
  },
  {
    "slug": "learn",
    "lang": "hi",
    "title": "अपनी तल योजना के माध्यम से वास्तु सीखें",
    "description": "वास्तु में किसी स्थान की दिशा, उसके विभिन्न भागों और वहाँ होने वाली गतिविधियों को समझने की लंबी परंपरा है। अपनी संपत्ति का साधारण चित्र इन विचारों को समझने में मदद करता है। पहले उत्तर पहचानें, सीमा चिह्नित करें और मध्य से दिशाओं का संबंध समझें। फिर अपने कमरे, कार्य क्षेत्र या अन्य गतिविधियाँ चिह्नित करें।",
    "sections": [
      {
        "title": "वास्तु पुरुष मंडल",
        "text": "मंडल किसी स्थान के भागों को क्रम से समझाने वाला आरेख है। पारंपरिक स्थापत्य नियोजन में एक वर्ग को छोटे वर्गों में बाँटकर प्रतीकात्मक व्यवस्था में हर हिस्से को स्थान दिया जाता है। वास्तु पुरुष पूरे स्थल का प्रतीक है। मंडल इस विचार को मध्य, परिधि और मुख्य दिशाओं से जोड़ता है।\n\nप्राचीन नियोजन परंपराओं में अलग आकार के मंडल मिलते हैं। आठ गुणा आठ वाले मंडल में 64 छोटे खाने होते हैं और नौ गुणा नौ वाले मंडल में 81। भवन के उपयोग और परंपरा के अनुसार अलग मंडल अपनाए जाते थे। ग्रिड से योजना के हिस्सों का आपसी संबंध और पूरे स्थल का क्रम समझा जा सकता है।",
        "diagram": "mandala",
        "diagram_alt": "Vastu Purusha Mandala — वास्तु पुरुष मंडल",
        "faq": [
          {
            "question": "क्या 64 और 81 खानों के मंडलों का मध्य भाग एक जैसा होता है?",
            "answer": "दोनों की मध्य रचना अलग होती है। प्रत्येक को उसकी अपनी ज्यामिति के अनुसार समझें।"
          }
        ],
        "items": [
          "एक आयत बनाएँ, उत्तर और मध्य चिह्नित करें और साधारण ग्रिड जोड़ें। हर हिस्से में वास्तव में क्या है, लिखें।"
        ]
      },
      {
        "title": "ब्रह्मस्थान",
        "text": "ब्रह्मस्थान पारंपरिक नियोजन मंडल का मध्य भाग है, जिसे ब्रह्मा से जोड़ा जाता है। आठ गुणा आठ के मंडल में चार मध्य खाने इसे दिखा सकते हैं। नौ गुणा नौ के मंडल में नौ मध्य खाने एक बड़ा वर्ग बनाते हैं। मध्य के आधार पर आसपास के हिस्सों का दिशाओं से संबंध समझा जाता है।\n\nआयताकार संपत्ति की योजना में दोनों विकर्णों का मिलन बिंदु ज्यामितीय संदर्भ देता है। मध्य भाग में पहले से गलियारा, बैठने का स्थान, खुला आँगन या कोई अन्य उपयोग हो सकता है। उसे योजना में दर्ज करें। अनियमित आकार वाली संपत्ति में चुने हुए मध्य संदर्भ को लिखें जिससे आसपास की दिशाओं को एक ही आधार पर समझा जा सके।",
        "diagram": "centre",
        "diagram_alt": "Brahmasthan — ब्रह्मस्थान",
        "faq": [
          {
            "question": "क्या ब्रह्मस्थान नौवीं कंपास दिशा है?",
            "answer": "यह मध्य क्षेत्र है, जिसके संदर्भ में चारों ओर के स्थान बताए जा सकते हैं।"
          }
        ],
        "items": [
          "आयताकार योजना की प्रति पर दोनों विकर्ण खींचें। मध्य क्षेत्र में मौजूद उपयोग और वहाँ से गुजरने वाले मार्ग दर्ज करें।"
        ]
      },
      {
        "title": "आठ दिशाएँ और सोलह दिशा क्षेत्र",
        "text": "चार मुख्य दिशाएँ उत्तर, पूर्व, दक्षिण और पश्चिम हैं। इनके बीच उत्तर-पूर्व, दक्षिण-पूर्व, दक्षिण-पश्चिम और उत्तर-पश्चिम हैं। संपत्ति में किसी गतिविधि का स्थान बताने के लिए ये आठ दिशाएँ उपयोगी हैं।\n\nकंपास से अधिक सटीक स्थान बताने के लिए पूरे वृत्त को सोलह क्षेत्रों में बाँटा जा सकता है। इससे उत्तर-उत्तर-पूर्व और पूर्व-दक्षिण-पूर्व जैसे संकरे दिशा क्षेत्रों के नाम मिलते हैं। आठ दिशाओं के मंडल में हर क्षेत्र 45° और सोलह दिशाओं के मंडल में 22.5° का होता है। कमरे का मध्य एक क्षेत्र में हो सकता है, जबकि उसकी पूरी सीमा पड़ोसी क्षेत्रों तक फैली रहती है।",
        "diagram": "zones8-16",
        "diagram_alt": "Eight directions and sixteen bearings — आठ दिशाएँ और सोलह दिशा क्षेत्र",
        "faq": [
          {
            "question": "सोलह दिशा क्षेत्रों का उपयोग कब करें?",
            "answer": "जब स्थान अधिक सटीक बताना हो। व्यापक स्थिति जानने के लिए आठ दिशाओं को समझना सरल है।"
          }
        ],
        "items": [
          "निश्चित उत्तर वाली योजना पर दिशा मंडल रखें। किसी क्षेत्र की सीमा के पास एक बिंदु बनाएँ और देखें कि मापा कोण बदलने पर उसका दिशा नाम किस तरह बदलता है।"
        ]
      },
      {
        "title": "पंचतत्त्व",
        "text": "भारतीय पारंपरिक विचारों में प्रकृति के विभिन्न रूप समझने के लिए पाँच तत्त्व बताए जाते हैं — पृथ्वी, जल, अग्नि, वायु और आकाश। पृथ्वी भूमि और सामग्री का विचार देती है। जल पानी के उपयोग और प्रवाह से जुड़ा है। अग्नि ताप और प्रकाश की ओर ध्यान दिलाती है। वायु आने-जाने वाली हवा का और आकाश स्थान के अलग-अलग भागों के संबंध का विचार कराता है।\n\nवास्तु में ये विचार भवन के उपयोग को समझने का माध्यम बन सकते हैं। पारंपरिक घरेलू नियोजन में दक्षिण-पूर्व में रसोई का वर्णन मिलता है, जिसे अग्नि के प्रतीक से समझा जाता है। आज की योजना पर भूमि, सतहें, पानी के स्थान, रसोई, खिड़कियाँ और आवाजाही के क्षेत्रों को चिह्नित किया जा सकता है। इन सुविधाओं को समझना अच्छी शुरुआत है।",
        "diagram": "elements",
        "diagram_alt": "Five elements — पंचतत्त्व",
        "faq": [
          {
            "question": "क्या सभी पंचतत्त्वों के लिए रंगीन वस्तुएँ रखनी आवश्यक हैं?",
            "answer": "इन पाँच विचारों से आप मौजूदा स्थान को समझ सकते हैं। रंग कमरे और उसके उपयोग के अनुसार चुनें।"
          }
        ],
        "items": [
          "योजना पर भूमि, पानी, ताप, खिड़कियों और खुली या उपयोग में आने वाली जगह के लिए अलग प्रतीक बनाएँ।"
        ]
      },
      {
        "title": "प्रवेश और मुख की दिशा",
        "text": "प्रवेश द्वार की दिशा के एक से अधिक पहलू होते हैं। बाहर निकलते समय जिस दिशा में मुख होता है, वह द्वार के मुख की दिशा है। संपत्ति के मध्य से द्वार कहाँ स्थित है, वह उसकी स्थान दिशा है। पारंपरिक भवन योजनाओं में परिधि पर खुले स्थानों के विन्यास पर ध्यान दिया जाता है। इससे समझ आता है कि एक ही दिशा में खुलने वाले दो द्वार अलग हिस्सों में हो सकते हैं।\n\nफ्लैट में अपनी इकाई के प्रवेश से शुरुआत करें। कारखाने में भूखंड का द्वार और भवन के द्वार अलग लिखें। बड़े परिसर में दुकान हो तो दुकान का सामने वाला प्रवेश और परिसर का साझा प्रवेश दोनों दिखाएँ।",
        "diagram": "entrance",
        "diagram_alt": "Entrances and facing — प्रवेश और मुख की दिशा",
        "faq": [
          {
            "question": "क्या उत्तरमुखी द्वार हमेशा उत्तर क्षेत्र के मध्य में होता है?",
            "answer": "उसका स्थान किनारे पर उसकी वास्तविक स्थिति पर निर्भर करता है।"
          }
        ],
        "items": [
          "उत्तर ऊपर वाली योजना में उत्तरी किनारे के दोनों कोनों के पास बाहर की ओर तीर बनाएँ। दोनों का मुख एक दिशा में है, जबकि उनका स्थान अलग है।"
        ]
      },
      {
        "title": "भूखंड के आकार",
        "text": "पारंपरिक स्थल नियोजन में संपत्ति की बाहरी सीमा पर ध्यान दिया जाता है। वर्ग और आयत जैसे सरल आकारों में मध्य और ग्रिड समझना आसान होता है। आधुनिक भवनों में खाली छोड़े भाग, बाहर निकले हिस्से, अनियमित सीमाएँ या अलग-अलग खंड हो सकते हैं।\n\nपहले से बने स्थान में वास्तविक सीमा बनाएँ। भूखंड और भवन की सीमाएँ अलग हों तो दोनों की योजनाएँ रखें। एल आकार या अलग खंडों के कारण मध्य तय करने में अस्पष्टता हो तो चुनी विधि दर्ज करें और हर संबंधित हिस्से का नाम लिखें। कई दिशा क्षेत्रों में फैली योजना के लिए उन सभी क्षेत्रों का वर्णन करें।",
        "diagram": "plot",
        "diagram_alt": "Plot shapes — भूखंड के आकार",
        "faq": [
          {
            "question": "क्या हर अनियमित संपत्ति के लिए आयत का मध्य ले सकते हैं?",
            "answer": "पहले आकार और संपत्ति के चुने दायरे पर ध्यान दें। संदर्भ बिंदु चुनने की विधि दर्ज करें।"
          }
        ],
        "items": [
          "एक आयत और समान बाहरी चौड़ाई वाला एल आकार बनाएँ। देखें उपयोग वाला हिस्सा कहाँ तक फैला है और अलग खंड पहचानें।"
        ]
      },
      {
        "title": "उत्तर कैसे पहचानें",
        "text": "तल योजना की समीक्षा उत्तर के संदर्भ से शुरू होती है। वास्तुचित्र या सर्वेक्षण योजना में तीर हो तो देखें वह किस उत्तर को दिखाता है। भौगोलिक उत्तर से दिशा का स्थिर संदर्भ मिलता है। चुंबकीय कंपास अपने स्थान के चुंबकीय क्षेत्र का अनुसरण करता है, इसलिए उसका माप भौगोलिक उत्तर से अलग हो सकता है।\n\nचुंबकीय दिशा में चिह्न सहित स्थानीय चुंबकीय विचलन जोड़कर परिणाम को 0° से 360° के बीच रखा जा सकता है। उदाहरण के लिए 40° चुंबकीय कोण और +3° विचलन से वास्तविक कोण 43° होगा। फ़ोन पहले से सुधार लागू कर सकता है। संख्या उपयोग करने से पहले उसका संदर्भ जाँचें। बड़ी धातु की वस्तुओं से माप बदल सकता है, इसलिए माप दोहराएँ और अनिश्चितता दर्ज करें।",
        "diagram": "north",
        "diagram_alt": "Finding north — उत्तर कैसे पहचानें",
        "faq": [
          {
            "question": "क्या हर छपी तल योजना के ऊपर उत्तर होता है?",
            "answer": "योजना का दिशा तीर देखें या पहचानी गई दीवार से उसका रुख तय करें।"
          }
        ],
        "items": [
          "योजना और वास्तविक संपत्ति में एक ही दीवार पहचानें। उसका रुख उत्तर के तीर से मिलाएँ। दिशा मंडल को उस संदर्भ के अनुसार घुमाएँ।"
        ]
      },
      {
        "title": "तल योजना समझें",
        "text": "जिस स्थान की समीक्षा करना चाहते हैं, उसकी योजना से शुरुआत करें। यह वास्तुकार का चित्र, स्पष्ट रेखाचित्र या सीमाओं और कमरों के नाम वाली तस्वीर हो सकती है। उत्तर का संदर्भ और सही बाहरी सीमा पहचानें। फिर मध्य और दिशाएँ चिह्नित करें।\n\nयोजना पर हर गतिविधि वाला भाग लिखें। घर में यह रसोई या शयनकक्ष हो सकता है। कारखाने में भंडारण या प्रेषण क्षेत्र और कार्यालय में स्वागत या कार्य स्थान हो सकता है। वास्तविक क्षेत्र तथा तुलना के बिंदु चिह्नित करें। मुख और स्थान का अंतर ध्यान में रखें और एक से अधिक क्षेत्र में फैले भाग दर्ज करें।\n\nअपनी योजना दर्ज करने के लिए क्षेत्र जाँच सूची उपयोग करें। अपनी जानकारी भरने से पहले संबंधित संपत्ति मार्गदर्शिका का उदाहरण देखें।",
        "diagram": "reading-plan",
        "diagram_alt": "Reading a floor plan — तल योजना समझें",
        "faq": [
          {
            "question": "क्या कागज़ पर बनी योजना की तस्वीर उपयोग कर सकते हैं?",
            "answer": "हाँ। स्पष्ट चित्र, पुष्ट सीमा और दिशा की सहायता से स्थान स्वयं चिह्नित किए जा सकते हैं।"
          }
        ],
        "href": "/vastu/tools/checklist/",
        "links": [
          {
            "label": "क्षेत्र जाँच सूची",
            "href": "/vastu/tools/checklist/"
          }
        ]
      },
      {
        "title": "पारंपरिक ग्रंथों को समझें",
        "text": "इन ग्रंथों से जुड़े भवन, नियोजन और बसावट के विचार समझें।",
        "links": [
          {
            "label": "बृहत्संहिता",
            "href": "/vastu/learn-brihat-samhita/"
          },
          {
            "label": "मानसार",
            "href": "/vastu/learn-manasara/"
          },
          {
            "label": "अग्निपुराण",
            "href": "/vastu/learn-agni-purana/"
          }
        ]
      },
      {
        "title": "गृह प्रवेश मुहूर्त",
        "text": "गृह प्रवेश के लिए मुहूर्त उपकरण का उपयोग करें।",
        "href": "/muhurat/?event=griha_pravesh#finder-h"
      }
    ]
  },
  {
    "slug": "learn-brihat-samhita",
    "lang": "en",
    "title": "Brihat Samhita — how traditional building plans were organised",
    "description": "Explore the relationship between site divisions, entrances, the centre and household activities in the Indian architectural tradition.",
    "sections": [
      {
        "title": "Thinking about the whole site",
        "text": "Brihat Samhita is a traditional work which includes discussions of building layout. Its approach treats the site as a connected whole. Divisions of a plan give people a way to describe different parts of the property. The middle, outer edge and directions each have a role in expressing the symbolic order of the place.\n\nA modern reader can begin with a drawing of their own property. Identify the real outline, establish north and locate the centre before describing its separate areas."
      },
      {
        "title": "Understanding doors and the perimeter",
        "text": "Traditional descriptions consider where an entrance sits along the outer edges. This is a more detailed question than the direction in which a door faces. Two doorways on the same wall can differ in position along that wall.\n\nThis distinction is easy to illustrate on a regular home plan. A door at the left-hand end of a north-facing boundary lies northwest of the centre, while one toward the right lies northeast. Both can face north. Record the entrance position and facing separately.",
        "diagram": "entrance",
        "diagram_alt": "Understanding doors and the perimeter"
      },
      {
        "title": "Considering household uses",
        "text": "The traditional description of household arrangements includes a cooking space in the southeast and a place of worship in the northeast. These placements belong to longstanding design traditions. The cooking area can be associated with the symbolism of fire, while the worship space reflects the importance given to a dedicated place for devotion.\n\nIn a present-day home, mark the actual kitchen and worship location before considering how either space is used. Record the existing cooking counter, sink and opening for ventilation. For a worship space, identify the prayer shelf or altar and the activities that share the room."
      },
      {
        "title": "Apply it to your drawing",
        "text": "Choose the boundary of the property you want to understand. Use a confirmed north reference and mark the middle. Locate each room and entrance on that drawing. Explore the Residential guide for a worked example and the Area guide for room-specific observations.",
        "faq": [
          {
            "question": "Do two north-facing doors have the same position?",
            "answer": "They may sit in different parts of their wall. Mark them both relative to the middle."
          },
          {
            "question": "Can I use these ideas to read an apartment?",
            "answer": "Yes. Begin with your own unit and mark the shared building access separately."
          }
        ],
        "links": [
          {
            "label": "Residential guide",
            "href": "/vastu/residential/"
          },
          {
            "label": "Area guide",
            "href": "/vastu/room-guide/"
          }
        ]
      }
    ]
  },
  {
    "slug": "learn-brihat-samhita",
    "lang": "hi",
    "title": "बृहत्संहिता — पारंपरिक भवन योजनाओं की रचना",
    "description": "भारतीय स्थापत्य परंपरा में स्थल के भागों, प्रवेश, मध्य और घरेलू गतिविधियों का संबंध समझें।",
    "sections": [
      {
        "title": "पूरे स्थल पर विचार",
        "text": "बृहत्संहिता एक पारंपरिक ग्रंथ है जिसमें भवन विन्यास की भी चर्चा है। इसमें स्थल की कल्पना एक जुड़े हुए संपूर्ण स्थान के रूप में मिलती है। योजना में विभिन्न भाग बनाकर संपत्ति के हिस्से समझे जाते हैं। मध्य, बाहरी सीमा और दिशाएँ स्थान के प्रतीकात्मक क्रम में भूमिका निभाती हैं।\n\nआज अपनी संपत्ति के एक चित्र से शुरुआत की जा सकती है। अलग क्षेत्रों का वर्णन करने से पहले उसकी वास्तविक सीमा, उत्तर और मध्य पहचानें।"
      },
      {
        "title": "द्वार और परिधि समझना",
        "text": "पारंपरिक वर्णन में ध्यान दिया जाता है कि प्रवेश द्वार बाहरी सीमा पर कहाँ स्थित है। यह द्वार के मुख की दिशा से अधिक विस्तृत बात है। एक ही दीवार के दो द्वार उस दीवार के अलग हिस्सों में हो सकते हैं।\n\nघर की साधारण योजना से यह अंतर समझ आता है। उत्तरमुखी सीमा के बाएँ छोर के पास द्वार मध्य से उत्तर-पश्चिम में और दाएँ छोर के पास द्वार उत्तर-पूर्व में स्थित हो सकता है। दोनों का मुख उत्तर हो सकता है। प्रवेश का स्थान और मुख अलग दर्ज करें।",
        "diagram": "entrance",
        "diagram_alt": "द्वार और परिधि समझना"
      },
      {
        "title": "घरेलू उपयोगों पर विचार",
        "text": "पारंपरिक घरेलू विन्यास में दक्षिण-पूर्व में रसोई और उत्तर-पूर्व में पूजा स्थल का वर्णन मिलता है। ये स्थान लंबे समय से चली आ रही नियोजन परंपराओं का हिस्सा हैं। रसोई को अग्नि के प्रतीक से और पूजा स्थल को आराधना के लिए अलग जगह के महत्त्व से समझा जा सकता है।\n\nआज के घर में पहले रसोई और पूजा स्थल की वास्तविक स्थिति चिह्नित करें। रसोई में मौजूदा चूल्हे की सतह, सिंक और हवा आने-जाने के खुले स्थान लिखें। पूजा के लिए चौकी या शेल्फ और उसी कमरे में होने वाली अन्य गतिविधियाँ पहचानें।"
      },
      {
        "title": "अपनी योजना पर लागू करें",
        "text": "जिस संपत्ति को समझना चाहते हैं उसकी सीमा चुनें। पुष्ट उत्तर रखें और मध्य चिह्नित करें। फिर हर कक्ष और प्रवेश की स्थिति दर्ज करें। उदाहरण के लिए आवासीय मार्गदर्शिका और कमरों की व्यावहारिक बातों के लिए क्षेत्र मार्गदर्शिका देखें।",
        "faq": [
          {
            "question": "क्या उत्तरमुखी दो द्वारों का स्थान एक होगा?",
            "answer": "दोनों दीवार के अलग हिस्सों में हो सकते हैं। मध्य के सापेक्ष दोनों की स्थिति लिखें।"
          },
          {
            "question": "क्या ये विचार फ्लैट को समझने में काम आ सकते हैं?",
            "answer": "हाँ। अपनी इकाई से शुरुआत करें और भवन का साझा प्रवेश अलग दिखाएँ।"
          }
        ],
        "links": [
          {
            "label": "आवासीय मार्गदर्शिका",
            "href": "/vastu/residential/"
          },
          {
            "label": "क्षेत्र मार्गदर्शिका",
            "href": "/vastu/room-guide/"
          }
        ]
      }
    ]
  },
  {
    "slug": "learn-manasara",
    "lang": "en",
    "title": "Manasara — orientation, grids and the centre",
    "description": "Understand how traditional architects considered direction and divided sites into meaningful patterns.",
    "sections": [
      {
        "title": "Establishing direction",
        "text": "Manasara describes setting out a site, including careful attention to the principal directions. Historically, sunlight and shadows offered a way to establish orientation. Once the directions were understood, builders could mark the axes and organise the selected ground.\n\nToday, a confirmed survey arrow or a carefully established true-north bearing can provide the orientation. Preserve that reference when you move between different floor drawings."
      },
      {
        "title": "Choosing a planning grid",
        "text": "The tradition describes a range of square grids rather than a single arrangement for every building type. A square can be divided into many cells. The arrangement allows planners to relate the central portion, surrounding cells and boundary. The eight-by-eight and nine-by-nine examples are useful for illustrating how the middle changes with grid size.",
        "diagram": "mandala",
        "diagram_alt": "Choosing a planning grid"
      },
      {
        "title": "Understanding the centre",
        "text": "The central region, Brahmasthan, has a symbolic association with Brahma in this tradition. The location of the middle can also help you read an actual drawing. On a rectangle, draw diagonals to locate its midpoint. For an irregular property, write down the reference method being used and where the actual space extends.\n\nThe central four cells of an eight-by-eight example and nine central cells of a nine-by-nine example can be coloured in a diagram so readers can see the relationship between a grid and its middle."
      },
      {
        "title": "Use it in an existing building",
        "text": "Begin with your actual property, orient it and mark a centre. Outline the areas you want to record. Use an eight-direction or sixteen-direction overlay to describe their measured position, and distinguish it from the axis of a doorway or seated person.",
        "faq": [
          {
            "question": "Does the diagram have to be square if my building is rectangular?",
            "answer": "The traditional grid is a useful illustration. Record the actual rectangular boundary when measuring your existing layout."
          },
          {
            "question": "Can I use the same north for upper floors?",
            "answer": "Yes, when the drawings correspond to the same orientation. Mark each floor's footprint and relevant centre separately."
          }
        ]
      }
    ]
  },
  {
    "slug": "learn-manasara",
    "lang": "hi",
    "title": "मानसार — दिशा निर्धारण, मंडल और मध्य",
    "description": "समझें कि पारंपरिक स्थापत्य में दिशा तय करके स्थल को अर्थपूर्ण भागों में कैसे व्यवस्थित किया जाता था।",
    "sections": [
      {
        "title": "दिशा निर्धारण",
        "text": "मानसार में स्थल की रचना के साथ मुख्य दिशाओं का ध्यान मिलता है। पुराने समय में सूर्य के प्रकाश और छाया से दिशा पहचानने की विधियाँ थीं। दिशाएँ तय होने के बाद अक्ष चिह्नित करके चुनी हुई भूमि व्यवस्थित की जा सकती थी।\n\nआज सर्वेक्षण का पुष्ट उत्तर तीर या सावधानी से भौगोलिक उत्तर की ओर लिया गया माप दिशा का संदर्भ दे सकता है। अलग मंज़िलों के चित्रों पर भी यही संदर्भ रखें।"
      },
      {
        "title": "नियोजन मंडल चुनना",
        "text": "परंपरा में हर भवन के लिए केवल एक व्यवस्था की जगह विभिन्न आकार वाले वर्गाकार मंडल मिलते हैं। वर्ग कई छोटे खानों में बाँटा जा सकता है। इससे मध्य, आसपास के भाग और बाहरी सीमा का संबंध समझा जाता है। आठ गुणा आठ और नौ गुणा नौ के उदाहरणों से मंडल के आकार के साथ मध्य भाग में परिवर्तन समझ आता है।",
        "diagram": "mandala",
        "diagram_alt": "नियोजन मंडल चुनना"
      },
      {
        "title": "मध्य समझना",
        "text": "इस परंपरा में ब्रह्मस्थान अर्थात मध्य क्षेत्र को ब्रह्मा से प्रतीकात्मक रूप से जोड़ा जाता है। वास्तविक योजना को पढ़ने में उसका मध्य भी उपयोगी संदर्भ हो सकता है। आयत के विकर्ण खींचकर मध्य बिंदु चिह्नित करें। अनियमित संपत्ति के लिए संदर्भ लेने की विधि और वास्तविक स्थान का विस्तार लिखें।\n\nआठ गुणा आठ वाले उदाहरण में चार मध्य खाने और नौ गुणा नौ वाले उदाहरण में नौ मध्य खाने रंग से दिखाए जा सकते हैं। इससे मंडल और उसके मध्य का संबंध स्पष्ट होता है।"
      },
      {
        "title": "बने हुए भवन में इसका उपयोग",
        "text": "अपनी वास्तविक संपत्ति से शुरू करें, उत्तर तय करें और मध्य चिह्नित करें। दर्ज करने वाले क्षेत्र बनाएँ। आठ या सोलह दिशा क्षेत्रों से स्थान की मापी स्थिति बताएं और उसे द्वार या बैठे व्यक्ति के मुख की दिशा से अलग रखें।",
        "faq": [
          {
            "question": "मेरा भवन आयताकार है, क्या आरेख वर्ग होना चाहिए?",
            "answer": "पारंपरिक ग्रिड विचार समझने के लिए उपयोगी है। मौजूदा विन्यास मापते समय वास्तविक आयताकार सीमा दर्ज करें।"
          },
          {
            "question": "ऊपर की मंज़िलों के लिए वही उत्तर ले सकते हैं?",
            "answer": "हाँ, यदि योजनाओं का रुख वही हो। हर मंज़िल की सीमा और मध्य अलग चिह्नित करें।"
          }
        ]
      }
    ]
  },
  {
    "slug": "learn-agni-purana",
    "lang": "en",
    "title": "Agni Purana — the arrangement of settlements and living spaces",
    "description": "Explore how traditional planning connected entry points, settlement functions and household spaces.",
    "sections": [
      {
        "title": "A view of the wider place",
        "text": "The Agni Purana includes traditional descriptions of planning a settlement. It considers elements of the wider place, such as entry points, different functions and distinct spaces, alongside individual living arrangements. The arrangement reflects the types of settlements and buildings present in its historical context.\n\nLooking at a site as a whole helps you connect the boundary, buildings and everyday activities. A modern property plan can be divided into a wider site view and more detailed views of its buildings."
      },
      {
        "title": "From the gate to the building",
        "text": "The outer boundary helps define the scope of a plan. Entry points give people access to different parts of the site. On a drawing, distinguish between the larger property entrance and the doorway of the building or unit where the activity happens.\n\nThis is helpful when examining an apartment complex, a factory plot with separate buildings or a shop within a larger shopping property. Each location can be described with the relevant boundary.",
        "diagram": "industrial-example",
        "diagram_alt": "From the gate to the building"
      },
      {
        "title": "Household activities",
        "text": "Traditional descriptions include the southeast as a cooking location and the northeast as a place associated with worship. They illustrate how an area's use was considered together with its position. Today those two preferences can be explored in a home plan by marking the actual cooking and prayer places.\n\nA present-day industrial or workplace plan includes many specialised activities. Outline their actual locations and routes, using the property-specific guide to understand work and service areas."
      },
      {
        "title": "Read your own property",
        "text": "On a first plan, mark the site boundary, gate and main buildings. On a detailed plan, mark each activity within the relevant building. Use the Industrial guide or Office & Shop guide to see worked examples, and the Space checklist to record your drawing.",
        "faq": [
          {
            "question": "Why keep two plans for a large site?",
            "answer": "The site drawing shows the relationship between buildings. The detailed plan describes spaces inside a particular building."
          },
          {
            "question": "How do I identify a shared entrance?",
            "answer": "Mark the outer gate on the larger plan and the actual unit door on the detailed plan."
          }
        ],
        "links": [
          {
            "label": "Industrial guide",
            "href": "/vastu/industrial/"
          },
          {
            "label": "Office & Shop guide",
            "href": "/vastu/office/"
          },
          {
            "label": "Space checklist",
            "href": "/vastu/tools/checklist/"
          }
        ]
      }
    ]
  },
  {
    "slug": "learn-agni-purana",
    "lang": "hi",
    "title": "अग्निपुराण — बसावट और रहने के स्थानों की व्यवस्था",
    "description": "जानें कि पारंपरिक नियोजन में प्रवेश, बसावट के अलग उपयोग और घरेलू स्थान कैसे जुड़े थे।",
    "sections": [
      {
        "title": "बड़े स्थल को देखना",
        "text": "अग्निपुराण में बसावट के नियोजन के पारंपरिक वर्णन मिलते हैं। व्यक्तिगत रहने की व्यवस्था के साथ प्रवेश, अलग गतिविधियाँ और विभिन्न हिस्सों जैसे बड़े स्थल के पहलुओं पर भी विचार मिलता है। यह वर्णन उस समय की बसावटों और भवनों के प्रकार से जुड़ा है।\n\nकिसी स्थल को पूरे रूप में देखने से उसकी सीमा, भवन और रोज़मर्रा के उपयोग का संबंध समझ आता है। आधुनिक संपत्ति की बड़ी स्थल योजना के साथ प्रत्येक भवन की विस्तृत योजना रखी जा सकती है।"
      },
      {
        "title": "मुख्य द्वार से भवन तक",
        "text": "बाहरी सीमा से योजना का दायरा तय होता है। प्रवेश बिंदुओं से लोग स्थल के अलग हिस्सों तक पहुँचते हैं। चित्र में बड़ी संपत्ति का प्रवेश और गतिविधि वाले भवन या इकाई का दरवाज़ा अलग दिखाएँ।\n\nयह फ्लैट परिसर, अलग भवनों वाले कारखाने के भूखंड या बड़े व्यावसायिक परिसर की दुकान को देखने में उपयोगी है। हर स्थान का वर्णन उसकी संबंधित सीमा के साथ किया जा सकता है।",
        "diagram": "industrial-example",
        "diagram_alt": "मुख्य द्वार से भवन तक"
      },
      {
        "title": "घरेलू गतिविधियाँ",
        "text": "पारंपरिक वर्णनों में दक्षिण-पूर्व को रसोई और उत्तर-पूर्व को पूजा से जुड़ा स्थान बताया गया है। इससे समझ आता है कि किसी क्षेत्र का उपयोग और उसका स्थान साथ विचार में लिए जाते थे। आज घर की योजना पर वास्तविक रसोई और पूजा की जगह चिह्नित करके इन दोनों प्राथमिकताओं को समझ सकते हैं।\n\nआधुनिक औद्योगिक स्थल या कार्यालय में कई विशेष गतिविधियाँ होती हैं। वास्तविक क्षेत्र और उनके मार्ग बनाएँ तथा कार्य और सेवा क्षेत्रों को समझने के लिए संबंधित संपत्ति मार्गदर्शिका उपयोग करें।"
      },
      {
        "title": "अपनी संपत्ति पढ़ें",
        "text": "पहली योजना में स्थल की सीमा, मुख्य द्वार और भवन लिखें। विस्तृत योजना में संबंधित भवन के अंदर हर गतिविधि चिह्नित करें। उदाहरणों के लिए औद्योगिक मार्गदर्शिका या कार्यालय एवं दुकान मार्गदर्शिका और अपनी योजना दर्ज करने के लिए क्षेत्र जाँच सूची देखें।",
        "faq": [
          {
            "question": "बड़े स्थल के लिए दो योजनाएँ क्यों रखें?",
            "answer": "स्थल चित्र भवनों का आपसी संबंध दिखाता है। विस्तृत योजना किसी एक भवन के अंदर का उपयोग समझाती है।"
          },
          {
            "question": "साझा प्रवेश कैसे पहचानें?",
            "answer": "बड़े स्थल चित्र पर बाहरी द्वार और विस्तृत योजना पर अपनी वास्तविक इकाई का दरवाज़ा चिह्नित करें।"
          }
        ],
        "links": [
          {
            "label": "औद्योगिक मार्गदर्शिका",
            "href": "/vastu/industrial/"
          },
          {
            "label": "कार्यालय एवं दुकान मार्गदर्शिका",
            "href": "/vastu/office/"
          },
          {
            "label": "क्षेत्र जाँच सूची",
            "href": "/vastu/tools/checklist/"
          }
        ]
      }
    ]
  }
]$content$::jsonb)
    as t(slug text,lang text,title text,description text,sections jsonb)
)
update public.vastu_pages p set title=c.title,description=c.description,sections=c.sections,reviewed_at=now(),
review_note='Approved bilingual original editorial concept and guide copy; no new directional claims. Sources retained in internal catalog and rule register.'
from page_content c where p.slug=c.slug and p.lang=c.lang;

with intros as (
  select * from jsonb_to_recordset($content$[
  {
    "slug": "home",
    "lang": "en",
    "title": "Vastu for your property.",
    "description": "Understand your home, factory, office or shop through its floor plan and directions. Explore practical guidance for each area and traditional concepts through clear diagrams."
  },
  {
    "slug": "home",
    "lang": "hi",
    "title": "आपकी संपत्ति के लिए वास्तु।",
    "description": "तल योजना और दिशाओं के माध्यम से अपने घर, कारखाने, कार्यालय या दुकान को समझें। हर क्षेत्र की व्यावहारिक बातें और पारंपरिक विचार स्पष्ट आरेखों से जानें।"
  },
  {
    "slug": "room-guide",
    "lang": "en",
    "title": "Vastu area guide.",
    "description": "Select your property type and find the area you want to understand. Explore what to record, the reasons for traditional or practical arrangements, and options for an existing layout."
  },
  {
    "slug": "room-guide",
    "lang": "hi",
    "title": "वास्तु क्षेत्र मार्गदर्शिका।",
    "description": "संपत्ति का प्रकार चुनें और जिस क्षेत्र को समझना चाहते हैं उसे खोजें। क्या दर्ज करें, पारंपरिक या व्यावहारिक व्यवस्था के पीछे का विचार और मौजूदा विन्यास के विकल्प देखें।"
  },
  {
    "slug": "tools",
    "lang": "en",
    "title": "Understand your property with Vastu tools.",
    "description": "Find a direction, mark the areas of your plan and review their arrangement."
  },
  {
    "slug": "tools",
    "lang": "hi",
    "title": "वास्तु उपकरणों से अपनी संपत्ति समझें।",
    "description": "दिशा पहचानें, योजना के क्षेत्र चिह्नित करें और उनकी व्यवस्था देखें।"
  },
  {
    "slug": "consultation",
    "lang": "en",
    "title": "Discuss your property.",
    "description": "Share the type of property and the questions you would like to discuss. You can attach a floor plan when submitting your enquiry."
  },
  {
    "slug": "consultation",
    "lang": "hi",
    "title": "अपनी संपत्ति पर चर्चा करें।",
    "description": "संपत्ति का प्रकार और जिन बातों पर चर्चा करना चाहते हैं, उन्हें लिखें। अनुरोध भेजते समय तल योजना भी संलग्न कर सकते हैं।"
  }
]$content$::jsonb) as t(slug text,lang text,title text,description text)
)
update public.vastu_pages p set title=c.title,description=c.description,
  sections=case when p.slug='room-guide' then '[]'::jsonb else p.sections end,
  reviewed_at=now(), review_note='Approved bilingual Vastu section introduction and property-specific guide.'
from intros c where p.slug=c.slug and p.lang=c.lang;

-- Keep the useful existing navigation while revising earlier editorial status wording.
update public.vastu_pages set sections=case when lang='en' then $content$[
  {"title":"Residential guide","text":"Explore a home, villa, flat or plot through its actual plan.","href":"/vastu/residential/"},
  {"title":"Industrial guide","text":"Understand the work areas, access and services of a factory, warehouse or workshop.","href":"/vastu/industrial/"},
  {"title":"Office & Shop guide","text":"Review workspaces, entrances, customer areas and facilities.","href":"/vastu/office/"},
  {"title":"Vastu area guide","text":"Explore the area you want to understand and ways to arrange the space you already use.","href":"/vastu/room-guide/"},
  {"title":"Understand your property with Vastu tools","text":"Find a direction, mark the areas of your plan and review their arrangement.","href":"/vastu/tools/"},
  {"title":"Learn Vastu through your own floor plan","text":"Discover traditional planning ideas through diagrams and examples.","href":"/vastu/learn/"},
  {"title":"Discuss your property","text":"Share your enquiry and attach a floor plan if you have one.","href":"/vastu/consultation/"},
  {"title":"Can I use the tools without a plan?","text":"Yes. Record the locations and directions you know or leave an uncertain direction blank."},
  {"title":"Can I keep my existing layout?","text":"Yes. Explore practical and reversible changes suited to the people and activities in your space. Follow applicable building and safety requirements for any changes to fixed services or construction."}
]$content$::jsonb else $content$[
  {"title":"आवासीय मार्गदर्शिका","text":"घर, विला, फ्लैट या भूखंड को उसकी वास्तविक योजना से समझें।","href":"/vastu/residential/"},
  {"title":"औद्योगिक मार्गदर्शिका","text":"कारखाने, गोदाम या कार्यशाला के कार्य क्षेत्रों, पहुँच और सेवाओं को समझें।","href":"/vastu/industrial/"},
  {"title":"कार्यालय एवं दुकान मार्गदर्शिका","text":"कार्यस्थल, प्रवेश, ग्राहक क्षेत्र और सुविधाओं की समीक्षा करें।","href":"/vastu/office/"},
  {"title":"वास्तु क्षेत्र मार्गदर्शिका","text":"जिस क्षेत्र को समझना चाहते हैं और उसकी मौजूदा व्यवस्था के विकल्प देखें।","href":"/vastu/room-guide/"},
  {"title":"वास्तु उपकरणों से अपनी संपत्ति समझें","text":"दिशा पहचानें, योजना के क्षेत्र चिह्नित करें और उनकी व्यवस्था देखें।","href":"/vastu/tools/"},
  {"title":"अपनी तल योजना के माध्यम से वास्तु सीखें","text":"आरेखों और उदाहरणों से पारंपरिक नियोजन के विचार जानें।","href":"/vastu/learn/"},
  {"title":"अपनी संपत्ति पर चर्चा करें","text":"अनुरोध दें और उपलब्ध होने पर तल योजना संलग्न करें।","href":"/vastu/consultation/"},
  {"title":"क्या योजना के बिना उपकरण उपयोग कर सकते हैं?","text":"हाँ। ज्ञात स्थान और दिशा दर्ज करें या अनिश्चित दिशा को खाली छोड़ें।"},
  {"title":"क्या मौजूदा विन्यास रख सकते हैं?","text":"हाँ। लोगों और गतिविधियों के अनुरूप आसानी से बदले जा सकने वाले सुझाव देखें। स्थिर सेवाओं या निर्माण में बदलाव के लिए लागू भवन और सुरक्षा नियमों का पालन करें।"}
]$content$::jsonb end where slug='home';
update public.vastu_pages set sections=case when lang='en' then $content$[
  {"title":"Find your direction","text":"Use a confirmed north reference and enter a bearing, or choose the direction you have measured.","href":"/vastu/tools/direction/"},
  {"title":"Review your floor plan","text":"Choose the property type, add a plan image if you have one, and mark its boundary, north and the areas you want to review.","href":"/vastu/tools/checklist/"},
  {"title":"Vastu area guide","text":"Explore each area and practical options for an existing layout.","href":"/vastu/room-guide/"},
  {"title":"Discuss your property","text":"Prepare the questions you would like to discuss and include your plan when you submit the enquiry.","href":"/vastu/consultation/"}
]$content$::jsonb else $content$[
  {"title":"अपनी दिशा पहचानें","text":"उत्तर का पुष्ट संदर्भ लेकर मापा कोण दें या अपनी ज्ञात दिशा चुनें।","href":"/vastu/tools/direction/"},
  {"title":"अपनी तल योजना की समीक्षा करें","text":"संपत्ति का प्रकार चुनें, चित्र उपलब्ध हो तो जोड़ें और उसकी सीमा, उत्तर एवं समीक्षा वाले क्षेत्र चिह्नित करें।","href":"/vastu/tools/checklist/"},
  {"title":"वास्तु क्षेत्र मार्गदर्शिका","text":"हर क्षेत्र और मौजूदा विन्यास के व्यावहारिक विकल्प देखें।","href":"/vastu/room-guide/"},
  {"title":"अपनी संपत्ति पर चर्चा करें","text":"चर्चा वाले सवाल तैयार करें और अनुरोध के साथ अपनी योजना संलग्न करें।","href":"/vastu/consultation/"}
]$content$::jsonb end where slug='tools';
update public.vastu_pages set sections=case when lang='en' then $content$[
  {"title":"Describe your property","text":"Share the property type, subtype, city, approximate area, facing, purpose and preferred language. Choose the contact mode and describe the areas you want to discuss."},
  {"title":"Share a floor plan securely","text":"Attach a plan with your consent using the enquiry form. Include a north arrow, property boundary and area labels if known. Your plan is held privately for review and you can request deletion."},
  {"title":"Prepare your own layout","text":"The space checklist can help you mark the boundary, north and areas of your plan before sharing your questions.","href":"/vastu/tools/checklist/"},
  {"title":"What happens next","text":"The Vyotish team will review your information and contact you using your preferred contact details."}
]$content$::jsonb else $content$[
  {"title":"संपत्ति का विवरण दें","text":"संपत्ति का प्रकार, उपप्रकार, शहर, अनुमानित क्षेत्रफल, मुख की दिशा, उद्देश्य और पसंदीदा भाषा दें। संपर्क माध्यम चुनें और चर्चा के क्षेत्र लिखें।"},
  {"title":"तल योजना सुरक्षित रूप से साझा करें","text":"अनुरोध फॉर्म में सहमति देकर योजना संलग्न करें। ज्ञात हों तो उत्तर का तीर, सीमा और क्षेत्र के नाम दें। योजना समीक्षा के लिए निजी रूप से रखी जाती है और इसे हटाने का अनुरोध कर सकते हैं।"},
  {"title":"अपना विन्यास तैयार करें","text":"सवाल भेजने से पहले क्षेत्र जाँच सूची से योजना की सीमा, उत्तर और क्षेत्रों को चिह्नित कर सकते हैं।","href":"/vastu/tools/checklist/"},
  {"title":"आगे क्या होगा?","text":"व्योतिष की टीम जानकारी की समीक्षा करके आपके पसंदीदा संपर्क विवरण पर उत्तर देगी।"}
]$content$::jsonb end where slug='consultation';

-- Keep the prior source releases immutable. The new snapshot recognises the
-- expanded area vocabulary; the underlying verified classical rules are unchanged.
with payload as (
  select jsonb_set(jsonb_set(r.snapshot-'report_template','{version}',to_jsonb('area-guide-4'::text)),
    '{space_types}',(select jsonb_agg(slug order by slug) from public.vastu_space_types where enabled)) snapshot
  from public.vastu_releases r join public.vastu_active_release a on a.release_id=r.id where a.singleton
), inserted as (
  insert into public.vastu_releases(version,schema_version,content_hash,snapshot,release_method,release_note)
  select 'area-guide-4',1,encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'),snapshot,
    'owner_delegated_textual','Approved property area guide editorial expansion; verified classical comparisons preserved.' from payload returning id
)
update public.vastu_active_release set release_id=inserted.id,generation=generation+1,updated_at=now() from inserted where singleton;
