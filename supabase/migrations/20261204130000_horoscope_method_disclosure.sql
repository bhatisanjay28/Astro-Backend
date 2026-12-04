update content_blocks as block
set payload = block.payload || revised.patch, updated_at = now()
from (values
  ('horoscope.disclosure', 'en', jsonb_build_object(
    'text', 'Choose the Vedic Moon sign you were born under. Each reading counts the transiting planets’ signs from your Moon sign and selects prewritten guidance. Yesterday, Today and Tomorrow follow the civil date in India Standard Time. Weeks run Monday to Sunday, months follow the Gregorian calendar, and the year runs January to December. This is a traditional guide for reflection. Outcomes are never guaranteed.',
    'technical', 'We use Astronomy Engine, the Lahiri ayanamsa, and mean lunar nodes. We sample the other planets at 00:05 IST and weight each Moon sign by how long it lasts that day. Our Gochar rules follow Sastri’s translation of Phaladīpikā. Vedha makes a blocked favourable transit neutral. Each category has its own planetary weights. Do/Avoid uses the strongest weighted influence, or a reflective Moon-house prompt if none qualifies. The weekly, monthly and yearly ratings reuse those daily scores. Retrogrades can shape the wording. The yearly page shows Saturn’s Sade Sati and Dhaiya phases where they apply. The yearly month commentary highlights Jupiter, Saturn and Rahu. The daily Moon card shows sign and nakshatra changes. The lucky card uses the strongest favourable planet across the window, or the opening date’s weekday ruler if none qualifies. For the yearly lucky card, we consider Jupiter, Saturn, Rahu and Ketu first. The mantra addresses the named graha. Colours, number and direction are Vyotish conventions.')),
  ('horoscope.disclosure', 'hi', jsonb_build_object(
    'text', 'अपनी जन्म चंद्र राशि चुनें। हर रीडिंग में गोचर ग्रहों की राशियाँ आपकी चंद्र राशि से गिनी जाती हैं और पहले से लिखा मार्गदर्शन चुना जाता है। बीते कल, आज और आने वाले कल की तारीख भारतीय मानक समय से तय होती है। सप्ताह सोमवार से रविवार है, महीने ग्रेगोरियन कैलेंडर के अनुसार हैं और वर्ष जनवरी से दिसंबर तक है। यह चिंतन के लिए पारंपरिक मार्गदर्शन है। किसी परिणाम की गारंटी नहीं है।',
    'technical', 'हम Astronomy Engine, लाहिड़ी अयनांश और राहु-केतु के लिए मध्यम चंद्र पात का उपयोग करते हैं। दूसरे ग्रहों की स्थिति भारतीय समय के अनुसार 00:05 बजे ली जाती है। चंद्रमा दिन में जिस राशि में जितनी देर रहता है, उसका भार उसी अवधि के अनुसार तय होता है। गोचर के नियम फलदीपिका के शास्त्री अनुवाद पर आधारित हैं। वेध से बाधित अनुकूल गोचर को तटस्थ माना जाता है। हर विषय में ग्रहों का भार अलग है। करें और बचें के सुझाव सबसे प्रभावी गोचर पर आधारित हैं। उपयुक्त गोचर न हो तो चंद्रमा के भाव के आधार पर चिंतन का सुझाव दिया जाता है। साप्ताहिक, मासिक और वार्षिक आकलन इन्हीं दैनिक मानों पर आधारित हैं। वक्री चाल का असर मार्गदर्शन की भाषा पर पड़ सकता है। वार्षिक पेज पर लागू होने पर शनि की साढ़े साती और ढैया के चरण दिखाए जाते हैं। वार्षिक माहवार व्याख्या में गुरु, शनि और राहु प्रमुख हैं। दैनिक चंद्र गोचर कार्ड राशि और नक्षत्र के बदलाव दिखाता है। शुभ कार्ड में अवधि का सबसे अनुकूल ग्रह चुना जाता है। ऐसा ग्रह न हो तो शुरुआती तारीख का वार-स्वामी लिया जाता है। वार्षिक शुभ कार्ड में पहले गुरु, शनि, राहु और केतु पर विचार होता है। मंत्र उसी ग्रह को संबोधित है जिसका नाम दिया गया है। रंग, अंक और दिशा व्योतिष की तय मान्यताओं के अनुसार हैं।')),
  ('horoscope.lucky_why', 'en', '{"planet_of_day":"{{planet}} had the strongest favourable influence for {{sign}} in this reading.","weekday":"{{planet}} rules the weekday at the start of this reading.","sign_lord":"{{planet}} rules your Moon sign."}'::jsonb),
  ('horoscope.lucky_why', 'hi', '{"planet_of_day":"इस रीडिंग में {{sign_hi}} राशि के लिए {{planet_hi}} का अनुकूल प्रभाव सबसे अधिक रहा।","weekday":"इस रीडिंग की शुरुआती तारीख के वार-स्वामी {{planet_hi}} हैं।","sign_lord":"{{planet_hi}} आपकी चंद्र राशि के स्वामी हैं।"}'::jsonb),
  ('horoscope.chandrashtama_tag', 'en', '{"text":"The Moon passes through the eighth sign from your birth Moon during this period. This is traditionally called Chandrashtama."}'::jsonb),
  ('horoscope.chandrashtama_tag', 'hi', '{"text":"इस अवधि में चंद्रमा आपकी जन्म चंद्र राशि से आठवीं राशि से गुज़रता है। परंपरा में इसे चंद्राष्टम कहते हैं।"}'::jsonb)
) as revised(block_key, lang, patch)
where block.block_key = revised.block_key and block.lang = revised.lang;

-- Replace the reviewed phrase variants while preserving later editorial changes.
update horoscope_library as phrase
set text = revised.new_text, updated_at = now()
from (values
  ('dos', 'en', 'Take the stairs and skip the lift.', 'Take a break in a way that suits you.'),
  ('dos', 'hi', 'लिफ़्ट छोड़कर सीढ़ियाँ चढ़ें।', 'अपनी सुविधा के अनुसार थोड़ा विश्राम लें।'),
  ('donts', 'en', 'Defer large purchases by a week.', 'Avoid overlooking costs when planning a purchase.'),
  ('donts', 'hi', 'बड़ी ख़रीद हफ़्ते भर के लिए टालें।', 'ख़रीद की योजना बनाते समय लागत की अनदेखी से बचें।'),
  ('donts', 'en', 'Let the big loan decision rest.', 'Avoid making assumptions about the terms of an offer.'),
  ('donts', 'hi', 'बड़ा क़र्ज़ फ़ैसला आराम पर रखें।', 'किसी प्रस्ताव की शर्तों के बारे में अनुमान लगाने से बचें।'),
  ('donts', 'en', 'Postpone expensive commitments politely.', 'Avoid letting pressure drive a spending decision.'),
  ('donts', 'hi', 'महँगे वादे विनम्रता से टाल दें।', 'दबाव में ख़र्च का फ़ैसला लेने से बचें।'),
  ('donts', 'en', 'Defer signing anything significant today.', 'Avoid skimming details you want to clarify.'),
  ('donts', 'hi', 'कोई बड़ा दस्तावेज़ आज पर हस्ताक्षर टालें।', 'जिन बारीकियों को समझना है, उन्हें सरसरी नज़र से देखने से बचें।'),
  ('donts', 'en', 'Avoid lending money today.', 'Avoid assuming everyone has the same expectations.'),
  ('donts', 'hi', 'आज उधार देने से बचें।', 'यह मानने से बचें कि सबकी अपेक्षाएँ एक जैसी हैं।')
) as revised(slot, lang, old_text, new_text)
where phrase.slot = revised.slot and phrase.lang = revised.lang and phrase.text = revised.old_text;
