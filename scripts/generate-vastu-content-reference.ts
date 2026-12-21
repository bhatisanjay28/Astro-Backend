/**
 * Rebuild the forward-only Vastu content migration from the approved BMAD copy.
 * Run from Astro-Meta with Bun:
 * bun backend/scripts/generate-vastu-content-reference.ts
 */
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const base = resolve(root, "_bmad-output/vastu/content/content-reference-2026");
const out = resolve(
  root,
  "backend/supabase/migrations/20261221024517_vastu_area_guide_content_reference.sql",
);
const read = async (file: string) =>
  (await Bun.file(resolve(base, file)).text()).replace(/\r\n/g, "\n");
type Locale = "en" | "hi";
type Section = {
  title: string;
  text: string;
  items?: string[];
  faq?: { question: string; answer: string }[];
  href?: string;
  links?: { label: string; href: string }[];
  diagram?: string;
  diagram_alt?: string;
};
type Page = { slug: string; lang: Locale; title: string; description: string; sections: Section[] };
const pages: Page[] = [];
const headings = (text: string, level: number): string[] =>
  text.split(new RegExp(`^#{${level}} `, "m")).slice(1);
const splitLanguages = (section: string) => {
  const en = section.match(/^### English\n([\s\S]*?)(?=^### हिन्दी\n)/m)?.[1];
  const hi = section.match(/^### हिन्दी\n([\s\S]*)/m)?.[1];
  if (!en || !hi) throw new Error("Missing bilingual section");
  return { en: en.trim(), hi: hi.trim() };
};
const stripNotes = (text: string) =>
  text.split(/^\*\*(?:Diagram|Design note|Illustration brief):\*\*/m)[0]!.trim();
const normalizeHref = (href: string) => href.replace(/^\/hi(?=\/)/, "");

function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((\/[^)]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
}
function linksIn(text: string) {
  return [
    ...new Map(
      [...text.matchAll(/\[([^\]]+)\]\((\/[^)]+)\)/g)].map((match) => {
        const href = normalizeHref(match[2]!);
        if (href.startsWith("//")) throw new Error("External href");
        return [href, { label: match[1]!, href }] as const;
      }),
    ).values(),
  ];
}
function linkFields(text: string) {
  const links = linksIn(text);
  return links.length === 1 ? { href: links[0]!.href, links } : links.length > 1 ? { links } : {};
}

function extractMarkedLine(text: string, label: string): string {
  const line = text.split("\n").find((line) => line.startsWith(`**${label}:**`));
  if (!line) throw new Error(`Missing ${label}`);
  return line.slice(label.length + 5).trim();
}
function faqLine(line: string): { question: string; answer: string } | undefined {
  const match = line.match(/^\*\*(?:FAQ — |प्रश्न — )?([^*]+[?？])\*\*\s+(.+)$/);
  return match ? { question: match[1]!.trim(), answer: plain(match[2]!) } : undefined;
}
function fromBlock(title: string, block: string): Section {
  const lines = stripNotes(block).split("\n");
  const items: string[] = [];
  const text: string[] = [];
  const faq: NonNullable<Section["faq"]> = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const entry = faqLine(line);
    if (entry) faq.push(entry);
    else if (/^\d+\.\s/.test(line)) items.push(plain(line.replace(/^\d+\.\s*/, "")));
    else if (/^[-*]\s/.test(line)) items.push(plain(line.replace(/^[-*]\s*/, "")));
    else text.push(plain(line));
  }
  return {
    title,
    text: text.join("\n\n"),
    ...(items.length ? { items } : {}),
    ...(faq.length ? { faq } : {}),
    ...linkFields(block),
  };
}

const areas = [];
for (const [property, filename] of [
  ["residential", "residential-areas.md"],
  ["industrial", "industrial-areas.md"],
  ["office", "office-shop-areas.md"],
] as const) {
  for (const section of headings(await read(filename), 2)) {
    const heading = section.split("\n")[0]!;
    const slugLine = section.match(/^Slug: ([-\w]+)$/m);
    const slug = slugLine?.[1] ?? heading.match(/ — ([-\w]+)$/)?.[1];
    if (!slug) throw new Error(`Missing slug for ${heading}`);
    const [label_en, label_hi] = heading
      .replace(/^\d+\. /, "")
      .replace(/ — [-\w]+$/, "")
      .split(" / ");
    if (!label_en || !label_hi) throw new Error(`Missing title for ${slug}`);
    const languages = splitLanguages(section);
    const localized = (lang: Locale) => {
      const lines = languages[lang].split("\n").filter((line) => line.startsWith("- **"));
      if (lines.length !== 6)
        throw new Error(`Expected six fields for ${property}/${slug}/${lang}`);
      const fields = lines.map((line) => {
        const match = line.match(/^- \*\*([^*]+)\*\*\s*(.+)$/);
        if (!match) throw new Error(`Unparsed field ${line}`);
        return { label: match[1]!, body: match[2]! };
      });
      const [quick, reason, observation, remedy, mistake, faq] = fields;
      if (!quick || !reason || !observation || !remedy || !mistake || !faq)
        throw new Error("Missing field");
      return {
        guidance: quick.body,
        remedy: remedy.body,
        detail: {
          reason: reason.body,
          observation: observation.body,
          mistake: mistake.body,
          faq_question: faq.label.replace(/^(?:FAQ|सवाल|प्रश्न) — /, ""),
          faq_answer: faq.body,
        },
      };
    };
    const en = localized("en"),
      hi = localized("hi");
    areas.push({
      property_type: property,
      space_type: slug,
      label_en,
      label_hi,
      guidance_en: en.guidance,
      guidance_hi: hi.guidance,
      remedy_en: en.remedy,
      remedy_hi: hi.remedy,
      detail_en: en.detail,
      detail_hi: hi.detail,
    });
  }
}
if (
  areas.length !== 46 ||
  new Set(areas.map((a) => `${a.property_type}/${a.space_type}`)).size !== 46
) {
  throw new Error("Area catalogue count mismatch");
}

const guideSections = headings(await read("property-guides.md"), 2);
const guideKeys = ["residential", "industrial", "office"];
for (const [index, raw] of guideSections.entries()) {
  const slug = guideKeys[index]!;
  const localized = splitLanguages(raw);
  const caption = raw.match(/Caption \(EN\) "([^"]+)"\. Caption \(HI\) "([^"]+)"/);
  for (const lang of ["en", "hi"] as const) {
    const text = stripNotes(localized[lang]);
    const title = extractMarkedLine(text, lang === "en" ? "Page title" : "पृष्ठ शीर्षक");
    const description = extractMarkedLine(text, lang === "en" ? "Introduction" : "परिचय");
    const sections = headings(text, 4).map((s, i) => {
      const split = s.indexOf("\n");
      const section = fromBlock(s.slice(0, split), s.slice(split + 1));
      if (i === 2) {
        section.diagram = `${slug}-example`;
        section.diagram_alt = caption?.[lang === "en" ? 1 : 2] ?? section.title;
      }
      return section;
    });
    if (sections.length !== 5) throw new Error(`Expected five guide sections for ${slug}/${lang}`);
    pages.push({ slug, lang, title, description, sections });
  }
}

const learn = headings(await read("learn-concepts.md"), 2);
const learnLanding = splitLanguages(learn[0]!);
const learnKeys = [
  "mandala",
  "centre",
  "zones8-16",
  "elements",
  "entrance",
  "plot",
  "north",
  "reading-plan",
];
for (const lang of ["en", "hi"] as const) {
  const intro = learnLanding[lang];
  const title = extractMarkedLine(intro, lang === "en" ? "Heading" : "शीर्षक");
  const description = intro
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("**"))
    .join("\n\n");
  const sections = learn.slice(1).map((raw, i): Section => {
    const heading = raw.split("\n")[0]!.replace(/^\d+\. /, "");
    const parts = heading.split(" — ");
    const localized = splitLanguages(raw);
    const alt = raw.match(/EN alt "([^"]+)"\. HI alt "([^"]+)"/);
    const body = stripNotes(localized[lang]);
    const paragraphs: string[] = [];
    const faq: NonNullable<Section["faq"]> = [];
    const items: string[] = [];
    for (const rawLine of body.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const q = line.match(/^\*\*(?:Question|प्रश्न):\*\* (.+?\?)\s+(.+)$/);
      const exercise = line.match(/^\*\*(?:Try it|स्वयं आज़माएँ):\*\* (.+)$/);
      if (q) faq.push({ question: q[1]!, answer: plain(q[2]!) });
      else if (exercise) items.push(plain(exercise[1]!));
      else paragraphs.push(plain(line));
    }
    return {
      title: parts[lang === "en" ? 0 : 1]!,
      text: paragraphs.join("\n\n"),
      diagram: learnKeys[i]!,
      diagram_alt: alt?.[lang === "en" ? 1 : 2] ?? heading,
      ...(faq.length ? { faq } : {}),
      ...(items.length ? { items } : {}),
      ...linkFields(body),
    };
  });
  if (sections.length !== 8) throw new Error("Eight Learn concepts required");
  sections.push({
    title: lang === "en" ? "Explore traditional texts" : "पारंपरिक ग्रंथों को समझें",
    text:
      lang === "en"
        ? "Explore the building, planning and settlement ideas associated with these works."
        : "इन ग्रंथों से जुड़े भवन, नियोजन और बसावट के विचार समझें।",
    links: [
      {
        label: lang === "en" ? "Brihat Samhita" : "बृहत्संहिता",
        href: "/vastu/learn-brihat-samhita/",
      },
      { label: lang === "en" ? "Manasara" : "मानसार", href: "/vastu/learn-manasara/" },
      { label: lang === "en" ? "Agni Purana" : "अग्निपुराण", href: "/vastu/learn-agni-purana/" },
    ],
  });
  sections.push({
    title: lang === "en" ? "Griha Pravesh Muhurat" : "गृह प्रवेश मुहूर्त",
    text:
      lang === "en"
        ? "Use the Muhurat finder for a house-entry event."
        : "गृह प्रवेश के लिए मुहूर्त उपकरण का उपयोग करें।",
    href: "/muhurat/?event=griha_pravesh#finder-h",
  });
  pages.push({ slug: "learn", lang, title, description, sections });
}

for (const raw of headings(await read("classical-articles.md"), 2)) {
  const slug = raw.split("\n")[0]!.split("/")[2]!;
  const diagram =
    slug === "learn-brihat-samhita"
      ? "entrance"
      : slug === "learn-manasara"
        ? "mandala"
        : "industrial-example";
  const localized = splitLanguages(raw);
  for (const lang of ["en", "hi"] as const) {
    const body = stripNotes(localized[lang]);
    const title = extractMarkedLine(body, lang === "en" ? "Title" : "शीर्षक");
    const description = extractMarkedLine(body, lang === "en" ? "Summary" : "सारांश");
    const sections = headings(body, 4).map((s, i) => {
      const split = s.indexOf("\n");
      const section = fromBlock(s.slice(0, split), s.slice(split + 1));
      if (i === 1) {
        section.diagram = diagram;
        section.diagram_alt = section.title;
      }
      return section;
    });
    if (sections.length !== 4)
      throw new Error(`Expected four article sections for ${slug}/${lang}`);
    pages.push({ slug, lang, title, description, sections });
  }
}

const introRows = (await read("section-copy.md"))
  .split("\n")
  .filter((line) => /^\| (?:Home|Area Guide|Tools overview|Consultation) \|/.test(line));
const introKeys: Record<string, string> = {
  Home: "home",
  "Area Guide": "room-guide",
  "Tools overview": "tools",
  Consultation: "consultation",
};
const introUpdates = introRows.flatMap((row) => {
  const [label, en, hi] = row
    .split("|")
    .slice(1, 4)
    .map((s) => s.trim());
  return [
    ["en", en],
    ["hi", hi],
  ].map(([lang, text]) => {
    const match = text?.match(/^\*\*([^*]+)\*\*\s+(.+)$/);
    if (!match || !label) throw new Error("Invalid section intro");
    return { slug: introKeys[label], lang, title: match[1], description: match[2] };
  });
});

const json = (value: unknown) => JSON.stringify(value, null, 2);
const newAreas = areas.filter(
  (a) =>
    a.property_type === "industrial" &&
    ["production", "utilities", "expansion"].includes(a.space_type),
);
const migration = `-- Generated from approved Vastu content-reference-2026 bilingual drafts.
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
  select * from jsonb_to_recordset($content$${json(newAreas)}$content$::jsonb)
    as t(space_type text,label_en text,label_hi text)
)
insert into public.vastu_space_types(slug,label_en,label_hi,safety_sensitive)
select space_type,label_en,label_hi,true from new_spaces;

with new_areas as (
  select * from jsonb_to_recordset($content$${json(newAreas)}$content$::jsonb)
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
  select * from jsonb_to_recordset($content$${json(areas)}$content$::jsonb)
    as t(property_type text,space_type text,label_en text,label_hi text,guidance_en text,guidance_hi text,remedy_en text,remedy_hi text,detail_en jsonb,detail_hi jsonb)
)
update public.vastu_area_catalog a set label_en=c.label_en,label_hi=c.label_hi,guidance_en=c.guidance_en,guidance_hi=c.guidance_hi,
  remedy_en=c.remedy_en,remedy_hi=c.remedy_hi,detail_en=c.detail_en,detail_hi=c.detail_hi
from approved_areas c where a.property_type=c.property_type and a.space_type=c.space_type;

with page_content as (
  select * from jsonb_to_recordset($content$${json(pages)}$content$::jsonb)
    as t(slug text,lang text,title text,description text,sections jsonb)
)
update public.vastu_pages p set title=c.title,description=c.description,sections=c.sections,reviewed_at=now(),
review_note='Approved bilingual original editorial concept and guide copy; no new directional claims. Sources retained in internal catalog and rule register.'
from page_content c where p.slug=c.slug and p.lang=c.lang;

with intros as (
  select * from jsonb_to_recordset($content$${json(introUpdates)}$content$::jsonb) as t(slug text,lang text,title text,description text)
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
`;
await Bun.write(out, migration);
console.log(
  `Wrote ${out}: ${areas.length} bilingual areas, ${pages.length} localized guides/articles, ${introUpdates.length} localized intros`,
);
