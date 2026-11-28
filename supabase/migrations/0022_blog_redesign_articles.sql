-- 0022: Blog redesign — seed articles from the Stitch "Vyotish Blog Redesign" content set.
-- 16 English articles (published, full bodies: 11 seeded below + 5 legacy articles reconciled in block 4)
-- + 17 Hindi DRAFT entries (headline+image only, empty bodies; publish_at NULL — the owner sets the
-- date when publishing, so a written-but-still-draft twin can never be sweep-promoted).
-- Existing 5 posts: featured images + author assigned; IDs/slugs/URLs/dates untouched.

-- 1. Existing posts: assign editorial byline + topical featured images from the design set.
UPDATE blog_posts SET author_name='Team Vyotish', featured_image_url='https://vyotish.com/images/blog/thumb_panchang_moon.jpg', alt_text='Vedic panchang almanac with tithi and nakshatra timings' WHERE slug='how-the-vedic-panchang-works' AND deleted_at IS NULL;
UPDATE blog_posts SET author_name='Team Vyotish', featured_image_url='https://vyotish.com/images/blog/solar-image-f046a1.jpg', alt_text='Sidereal zodiac wheel with the twelve rashis' WHERE slug='the-twelve-rashis-a-computation-first-introduction' AND deleted_at IS NULL;
UPDATE blog_posts SET author_name='Team Vyotish', featured_image_url='https://vyotish.com/images/blog/thumb_vedic_astro.jpg', alt_text='Sunrise over the horizon marking the Vedic day''s start' WHERE slug='why-the-vedic-day-begins-at-sunrise' AND deleted_at IS NULL;
UPDATE blog_posts SET author_name='Team Vyotish', featured_image_url='https://vyotish.com/images/blog/thumb_marriage_kundli.jpg', alt_text='Birth charts prepared for Manglik dosha analysis' WHERE slug='demystifying-manglik-dosha' AND deleted_at IS NULL;
UPDATE blog_posts SET author_name='Team Vyotish', featured_image_url='https://vyotish.com/images/blog/thumb_dasha_periods.jpg', alt_text='Daytime Choghadiya and Abhijit muhurat time slots' WHERE slug='choghadiya-abhijit-muhurat-everyday-decisions' AND deleted_at IS NULL;

-- 2. Category id lookup helper: inserts reference categories by slug.
INSERT INTO blog_posts (slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_id)
SELECT v.slug, v.title, v.content_md, v.excerpt, v.intro_md, v.featured_image_url, v.alt_text, v.status::text, v.lang::text, v.publish_at::timestamptz,
       v.seo_title, v.seo_description, v.reading_minutes::integer, v.author_name, v.is_featured::boolean, v.translation_group_id::uuid, c.id
FROM (VALUES
  ('rohini-nakshatra-star-of-growth-and-creativity', 'Understanding Rohini Nakshatra: The Star of Growth and Creativity', 'Rohini is the nakshatra that classical Jyotish treats as the most fertile point of the lunar zodiac. Sitting at the heart of Taurus, it is owned by the Moon himself and is linked to Aldebaran, one of the brightest fixed stars in the sky. When the Moon occupies Rohini in a birth chart, tradition holds that the person carries a distinct signature: warmth, attraction, artistic taste, and a steady drive to grow things — families, wealth, gardens, institutions, works of art. This article walks through what Rohini means, how its four padas differ, and how to work with its energy in a grounded way.

## Why Rohini Is Called the Star of Growth

The Sanskrit name Rohini comes from a root meaning "to grow" or "to rise". Among the 27 nakshatras, it is the one most closely tied to fructification: seeds sprouting, crops ripening, creative projects taking visible shape. Its presiding deity is Brahma (Prajapati), the creator, and its symbol is an ox-cart — a vehicle of cultivation and abundance.

Two structural facts reinforce this character. First, Rohini''s lord is the Moon, the graha of mind, feeling, nourishment and popularity. Second, Rohini lies wholly within Taurus, the sign where the Moon reaches exaltation. A nakshatra ruled by the Moon, inside the Moon''s strongest sign, gives this asterism an unusually pure lunar expression: comfort, beauty, emotional depth and the ability to attract and sustain.

## Position and Padas

Rohini spans 10°00′ to 23°20′ Taurus and divides into four padas of 3°20′ each. Because Taurus is a fixed sign, its navamsa sequence begins from Capricorn:

### Rohini Pada 1 (10°00′–13°20′ Taurus)

Falls in the Capricorn navamsa. The most practical and disciplined expression — growth pursued through patience, structure and long-term effort. Careers that reward steady building suit this pada.

### Rohini Pada 2 (13°20′–16°40′ Taurus)

Falls in the Aquarius navamsa. Adds a socially minded, unconventional streak: growth through communities, networks and humanitarian or technical interests.

### Rohini Pada 3 (16°40′–20°00′ Taurus)

Falls in the Pisces navamsa. The most imaginative and artistic pada — music, poetry, visual arts and a gentle, compassionate temperament.

### Rohini Pada 4 (20°00′–23°20′ Taurus)

Falls in the Aries navamsa. The most assertive face of Rohini: ambition and material drive are stronger, and the calm Taurean patience runs a little hotter.

## Rohini in a Birth Chart

The strongest signal comes from the Moon in Rohini, since the Moon is both the planet of mind and the nakshatra''s own lord. Such charts typically show emotional intelligence, physical attractiveness, a love of comfort and fine things, and a creative temperament that needs an outlet. The same qualities colour the fourth house or Taurus planets placed here.

Rohini''s influence is read through whichever graha occupies it, not through the Moon alone:

- **Sun in Rohini** — dignity and creative authority; leadership expressed with warmth rather than force.
- **Mercury or Venus in Rohini** — strong aesthetic gifts; commerce, design, music, writing and the luxury or food trades are natural fields.
- **Mars in Rohini** — productive energy directed into building and cultivating; can also bring stubborn persistence.
- **Jupiter or Saturn in Rohini** — growth of wealth and property, especially when the dasha and transit support it.

![Rohini''s region of the night sky with the bright star Aldebaran among the constellations](https://vyotish.com/images/blog/thumb_nakshatra_stars.jpg)

## Rohini and Muhurat Thinking

Because Rohini is fixed and fertile, electional (muhurta) tradition assigns it to beginnings meant to last: sowing, construction, planting trees, starting long-term investments, or commissioning permanent works. Conversely, it is avoided for quick, transient matters where a movable nakshatra serves better. Checking the Moon''s nakshatra in the daily panchang is the practical way to spot a Rohini day.

## Working with Rohini Energy

Rohini rewards cultivation and punishes neglect. Its shadow side — possessiveness, indulgence, resistance to change — softens when the energy is given constructive outlets:

1. Commit to one creative or financial project that compounds slowly over years.
2. Keep comfort in service of growth: invest in tools, learning and health rather than pure accumulation.
3. Time important durable beginnings to a Rohini day when the full panchang supports it.

## Summary

Rohini condenses what the Moon does best: nourish, beautify and grow. Whether it appears as a birth Moon, a strong Taurus placement or a fertile day in the panchang, its message is consistent — build slowly, care deeply, and let what you plant have time to ripen.', 'Explore why classical Jyotish celebrates Rohini as the Moon''s most cherished mansion and how it shapes creative drive.', 'Rohini is the nakshatra that classical Jyotish treats as the most fertile point of the lunar zodiac. Sitting at the heart of Taurus, it is owned by the Moon himself and is linked to Aldebaran, one of the brightest fixed stars in the sky. When the Moon occupies Rohini in a birth chart, tradition holds that the person carries a distinct signature: warmth, attraction, artistic taste, and a steady drive to grow things — families, wealth, gardens, institutions, works of art. This article walks through what Rohini means, how its four padas differ, and how to work with its energy in a grounded way.', 'https://vyotish.com/images/blog/thumb_nakshatra_stars.jpg', 'Rohini''s region of the night sky with the bright star Aldebaran among the constellations', 'published', 'en', '2026-11-18T01:00:00Z', 'Rohini Nakshatra: Star of Growth and Creativity | Vyotish', 'Rohini nakshatra meaning, its four padas, Moon-in-Rohini charts, muhurat use and practical ways to work with its fertile, creative energy.', 4, 'Team Vyotish', false, 'b0989a13-f4ef-4467-bb30-2912253dd428', 'nakshatra-astrology'),
  ('how-to-read-the-lagna-chart-ascendant-houses-strength', 'How to Read the Lagna Chart: Ascendant, Houses, and Planetary Strength', 'A Janma Kundli can look intimidating: twelve houses, nine grahas, a dozen divisional charts, and hundreds of possible combinations. Yet almost every sound interpretation begins the same way — with the Lagna, the ascending sign, and the web of strengths that surrounds it. This guide walks through a step-by-step reading order you can apply to any North-Indian or South-Indian style chart, from the first house lord to an honest assessment of planetary strength.

## Step 1: Establish the Lagna and Its Lord

The Lagna (ascendant) is the sign rising on the eastern horizon at the moment of birth. It sets the entire frame of the chart: which house each planet occupies and which sign rules each house. Before interpreting anything else, note three things:

1. **The Lagna sign itself** — the body, temperament and overall life orientation.
2. **The Lagna lord (Lagnesh)** — the single most important planet in the chart. Its sign, house and condition describe how the person steers their life.
3. **Planets placed in the first house** — they colour the personality directly.

A Lagna lord in a good house (1, 2, 4, 5, 9, 10, 11) with clear dignity usually indicates a chart whose efforts convert into results. A Lagna lord that is debilitated, combust or hemmed between malefics asks for more care before judging anything else in the chart.

## Step 2: Read the Twelve Houses as Life Departments

Each bhava governs a department of life. The essentials:

- **1st** — self, body, vitality
- **2nd** — wealth, speech, family sustenance
- **3rd** — courage, siblings, effort, communication
- **4th** — home, mother, emotional foundations, property
- **5th** — intelligence, children, creativity, past merit
- **6th** — work and service, health challenges, conflicts, debts
- **7th** — partnership, marriage, the "other"
- **8th** — transformation, longevity, shared resources, the unseen
- **9th** — dharma, fortune, teachers, father, long journeys
- **10th** — career, public standing, action in the world
- **11th** — gains, networks, fulfilment of desires
- **12th** — loss, retreat, foreign lands, liberation

A planet''s house placement tells you *where* its energy operates; its sign tells you *how*. The house lord of any bhava matters as much as the occupants — an empty house still "happens" through its lord.

![Janma Kundli chart diagram with ascendant, houses and planetary placements](https://vyotish.com/images/blog/thumb_kundli_chart.jpg)

## Step 3: Judge Planetary Strength Before Judging Results

Classical Jyotish weighs six sources of strength together (known as Shad Bala). Even without computing full scores, a practical reader checks the same ingredients:

### Dignity in the Zodiac

Exaltation, own sign, moolatrikona and friendly signs strengthen a planet; debilitation and enemy signs weaken it. Retrogression and combustion modify results further.

### Navamsa (D9) Confirmation

A planet strong in the rashi but weak in navamsa delivers uneven results, and vice versa. The D9 is the first place classical readers go to confirm or question a rashi-level judgement.

### Aspects and Conjunctions

Graha drishti follows fixed rules — every planet aspects the 7th from itself, while Mars, Jupiter and Saturn add special aspects (4th/8th for Mars, 5th/9th for Jupiter, 3rd/10th for Saturn). Benefic conjunctions support; malefic occupation and aspecting pressurise.

### House Placement

Planets in kendras (1, 4, 7, 10) act visibly; planets in upachaya houses (3, 6, 10, 11) grow over time; planets in dusthana houses (6, 8, 12) deliver through difficulty unless other factors rescue them.

## Step 4: Follow the Reading Order

A repeatable workflow prevents the most common failure — declaring results before checking conditions:

1. Lagna, Lagna lord, Moon sign and Nakshatra (the mind''s baseline).
2. Sun, Moon and Lagna lord strength — the chart''s three anchors.
3. Kendra and trikona occupants and lords — the "good offices" of the chart.
4. Dashas in force — a promise activates only when its time arrives.
5. Transits as timing support, never as the primary judge.

## Common Beginner Mistakes

- **Reading a single placement in isolation.** One debilitated planet rarely defines a chart; its dispositor, aspects and dasha context decide the outcome.
- **Mixing zodiacs.** A sidereal chart must be read sidereally throughout, including vargas.
- **Treating house lords and occupants as interchangeable.** They answer different questions — the lord describes the department''s flow, occupants describe what lives there.
- **Judging transits without dashas.** A favourable transit on an inactive promise changes little.

## Summary

Reading a Lagna chart is an exercise in disciplined order: anchor the ascendant, map the houses, weigh real strength, and only then interpret. The chart rewards patience — the same patience it asks you to predict.', 'A step-by-step guide to interpreting your Janma Kundli starting from the first house lord and Shad Bala.', 'A Janma Kundli can look intimidating: twelve houses, nine grahas, a dozen divisional charts, and hundreds of possible combinations. Yet almost every sound interpretation begins the same way — with the Lagna, the ascending sign, and the web of strengths that surrounds it. This guide walks through a step-by-step reading order you can apply to any North-Indian or South-Indian style chart, from the first house lord to an honest assessment of planetary strength.', 'https://vyotish.com/images/blog/thumb_kundli_chart.jpg', 'Janma Kundli chart diagram with ascendant, houses and planetary placements', 'published', 'en', '2026-11-15T01:00:00Z', 'How to Read the Lagna Chart: Ascendant & Houses | Vyotish', 'Step-by-step Janma Kundli reading: Lagna and its lord, the twelve bhavas, Shad Bala strength checks, navamsa confirmation and common beginner mistakes.', 4, 'Team Vyotish', false, 'eb24aee9-3ed0-4c01-a6aa-8516c6a2e67a', 'kundli-birth-chart'),
  ('five-limbs-of-panchang-tithi-vara-nakshatra-yoga-karana', 'The Five Limbs of Panchang: Tithi, Vara, Nakshatra, Yoga, and Karana', 'The word Panchang literally means "five limbs" (pancha + anga). Every traditional Hindu almanac describes a day through five limbs: Tithi, Vara, Nakshatra, Yoga and Karana. Together they form a compact language for time — one that decides everything from the day a festival falls on to whether a marriage, griha pravesh or business launch should be scheduled. This article explains each limb, why it exists, and how they interlock in everyday use.

## Why Five Limbs?

A day in Vedic timekeeping is not a uniform block of 24 hours. It is a moving window between one sunrise and the next, and within that window several independent astronomical cycles are running at once — the Moon''s phase, the Moon''s star, the Sun–Moon angular distance, and half-lunar-day divisions. Each limb captures one of these cycles. Reading all five together gives a complete "weather report" of the day''s subtle quality.

## Limb 1: Tithi — the Lunar Phase

A tithi is the time the Moon takes to gain exactly 12 degrees of elongation from the Sun. Fifteen tithis build each fortnight (paksha), from Pratipada to Purnima (full Moon) or Amavasya (new Moon). Tithi governs the emotional and ceremonial tone of a day: Shukla tithis favour beginnings and expansion, Krishna tithis favour completion and consolidation. Festivals are pinned to tithis — Deepavali to Amavasya, Janmashtami to Krishna Ashtami — which is why their dates move across the Gregorian calendar every year.

## Limb 2: Vara — the Weekday

Vara is the weekday, but measured sunrise to sunrise rather than midnight to midnight. Each vara is ruled by a graha: Ravivara by the Sun, Somavara by the Moon, Mangalavara by Mars, Budhavara by Mercury, Guruvara by Jupiter, Shukravara by Venus and Shanivara by Saturn. The ruling graha sets the day''s working character — Guruvara for teaching and counsel, Shanivara for discipline and service — and vara choice is the first filter in classical muhurta selection.

## Limb 3: Nakshatra — the Moon''s Star

The zodiac divides into 27 nakshatras of 13°20′ each; the nakshatra in force is simply the one the Moon occupies. This limb is the most personal of the five — it colours the mind of the day and anchors traditions such as naming ceremonies (where the birth nakshatra determines the syllable) and the day-specific observances marked in regional almanacs. For muhurta work, nakshatra is weighed heavily: some stars favour travel, others construction, others quiet devotion.

![Moon phase and nakshatra calculation shown against the lunar calendar](https://vyotish.com/images/blog/thumb_panchang_moon.jpg)

## Limb 4: Yoga — the Sun–Moon Angle

Not to be confused with postural yoga, this yoga is the thirteenth of 27 divisions of the combined longitudinal motion of Sun and Moon (each spanning 13°20′ of their sum). The sequence begins with Vishkambha and ends with Vaidhriti. Each yoga carries a distinct quality — some support resolution and boldness, others are traditionally avoided for travel or important beginnings. The panchang lists the running yoga with its end time so that readers know which quality dominates the day.

## Limb 5: Karana — Half of a Tithi

A karana is half a tithi: the interval in which the Moon gains 6 degrees of elongation. There are 60 karanas in a lunar month, drawn from eleven names — eight "moving" karanas that repeat in a fixed pattern, and four "fixed" ones that occur once per month at the junctions of the pakshas. Karana is the finest-grained limb and matters most for short ceremonies where the exact half-day window decides feasibility.

## How the Five Limbs Work Together

A classical day-entry in a panchang reads like a sentence: "This day runs under Krishna Panchami tithi until 10:57 pm; Shanivara vara; Moon in Mula nakshatra; Vyaghata yoga; and Kaulava–Taitila karanas." Each clause answers a different question:

1. **Tithi** — what is the Moon''s phase and ceremonial tone?
2. **Vara** — which graha governs effort today?
3. **Nakshatra** — where does the mind settle?
4. **Yoga** — what is the day''s overall quality?
5. **Karana** — is the fine-grained window usable?

A day is "good" for a purpose when the relevant limbs support it — no single limb decides alone, and a strong vara can carry a neutral nakshatra while an adverse karana can disqualify a brief ceremony.

## Reading the Panchang Practically

For daily planning, start with the two most visible limbs — vara and tithi — then check nakshatra for matters of mind and muhurta, and consult yoga and karana for precise windows. Modern tools (including Vyotish''s own daily panchang, computed from accurate ephemeris with sunrise-based boundaries) deliver all five limbs with exact end times, which is precisely what the classical almanac intended: not vague "good days", but a precise map of the day''s moving parts.

## Summary

Tithi, Vara, Nakshatra, Yoga and Karana are five independent astronomical rhythms layered over one sunrise-to-sunrise day. Learn to read them together and the panchang stops being a list of foreign terms and becomes what it was designed to be — a practical instrument for choosing time well.', 'Understand how traditional lunar–solar calculations organise daily time and spiritual observances.', 'The word Panchang literally means "five limbs" (pancha + anga). Every traditional Hindu almanac describes a day through five limbs: Tithi, Vara, Nakshatra, Yoga and Karana. Together they form a compact language for time — one that decides everything from the day a festival falls on to whether a marriage, griha pravesh or business launch should be scheduled. This article explains each limb, why it exists, and how they interlock in everyday use.', 'https://vyotish.com/images/blog/thumb_panchang_moon.jpg', 'Moon phase and nakshatra calculation shown against the lunar calendar', 'published', 'en', '2026-11-12T01:00:00Z', 'Five Limbs of Panchang: Tithi to Karana | Vyotish', 'What panchang means: tithi, vara, nakshatra, yoga and karana explained, with how the five limbs combine for festivals, muhurat and daily planning.', 5, 'Team Vyotish', false, '7b66e059-d5ee-4f13-8dad-479e6b6cdd12', 'panchang-hindu-calendar'),
  ('sidereal-vs-tropical-zodiac-why-ayanamsha-matters', 'Sidereal vs. Tropical Zodiac: Why Ayanamsha Matters in Jyotish', 'Ask a Western astrologer and a Vedic astrologer for your chart and you will usually get two different answers for your Sun sign — often a full sign apart. Both systems look at the same sky with the same planets; what differs is the reference frame. The Vedic system uses the sidereal zodiac, anchored to the fixed stars, while the Western mainstream uses the tropical zodiac, anchored to the equinox point. The gap between the two frames is the ayanamsha, and understanding it is essential to reading any Jyotish chart correctly.

## One Sky, Two Reference Frames

The tropical zodiac defines 0° Aries as the point where the Sun crosses the equator heading north — the vernal equinox. The sidereal zodiac defines 0° Aries by the actual position of the stellar background against which that crossing happens. Because the Earth''s axis slowly precesses like a spinning top, the equinox point drifts backwards through the constellations at roughly 50 arc-seconds per year — about one degree every 72 years.

That drift means the two zodiacs were aligned at some point in history and have been separating ever since. Today the gap — the ayanamsha — is close to 24 degrees. A planet at tropical 26° Leo sits at sidereal 2° Leo. Your "tropical Leo" Sun may well be a sidereal Cancer Sun.

## What the Ayanamsha Actually Measures

An ayanamsha is a single number: the longitudinal distance between the tropical 0° Aries and the chosen sidereal 0° Aries at a given date. Subtracting it from tropical longitudes yields sidereal ones:

sidereal longitude = tropical longitude − ayanamsha

At the current epoch the value increases by roughly 50 arc-seconds per year, so ephemerides publish it year by year. Precision matters at house cusps and sign boundaries: a 6-arc-minute difference between two ayanamsha schools can move a planet across a boundary that was already close.

## Lahiri (Chitrapaksha) and Other Schools

Several ayanamshas are in use, differing slightly in where they anchor the sidereal frame:

- **Lahiri (Chitrapaksha)** — the government of India''s official standard and the default in mainstream Jyotish software. It anchors the frame so that the star Spica (Chitra) marks 180° exactly, and it is the ayanamsha Vyotish uses for all calculations.
- **Raman** — a variant favoured in some South Indian lineages, a few arc-minutes earlier.
- **KP (Krishnamurti)** — used in the KP system for its own sub-lord logic.
- **J2000 / Fagan–Bradley** — used mostly in Western sidereal practice.

For most charts the differences are tiny, but for planets within a degree of a sign boundary they can change the sign itself — which is why every serious Jyotish chart states its ayanamsha explicitly.

![Comparison of sidereal and tropical zodiac reference frames in the zodiac belt](https://vyotish.com/images/blog/thumb_vedic_astro.jpg)

## Why the Difference Matters in Practice

### Sign Placements

The most visible effect: sign placements shift back by roughly one sign per 24 degrees. Sun signs, Moon signs and Lagna all move. A tropical Sagittarius ascendant at 10° becomes sidereal Scorpio 16° — a different ruler, different element, different entire chart interpretation.

### House Boundaries

Whole-sign houses are safe once signs are fixed, but degree-based house systems (equal, Placidus used by some crossover practitioners) shift their cusps with the ayanamsha. Bhava-chalit charts in Jyotish depend on the same precision.

### Divisional Charts

The D9 navamsa is the most sensitive common varga — every 3°20′ of sidereal longitude changes the navamsa sign. A 24-degree ayanamsha difference reshuffles almost the entire D9, which is why mixing tropical and sidereal data is never acceptable.

## What Stays the Same

Not everything changes between the frames. Aspects by degree, retrograde status, planetary speed, eclipses and the raw astronomy of conjunctions are frame-independent. Vedic and Western astrology differ far more in interpretive method — dashas, house philosophy, remedial tradition — than in the underlying planetary positions they observe.

## Which Frame Should You Use?

If you are reading Jyotish — nakshatras, dashas, vargas, Vedic remedies — you must use the sidereal zodiac with a stated ayanamsha, almost always Lahiri. If you read Western psychological astrology, the tropical frame is that tradition''s own coherent choice. The error to avoid is mixing: a sidereal Moon with a tropical navamsa produces a chart that belongs to no tradition.

## Summary

The ayanamsha is the bridge between the stellar zodiac of the rishis and the equinox-anchored zodiac of the modern West. Knowing it explains why your signs differ between systems, why Jyotish software always asks for it, and why "your real sign" depends on which frame — and therefore which tradition — you are reading.', 'Learn the astronomical difference between Lahiri Chitrapaksha Ayanamsha and Western tropical degrees.', 'Ask a Western astrologer and a Vedic astrologer for your chart and you will usually get two different answers for your Sun sign — often a full sign apart. Both systems look at the same sky with the same planets; what differs is the reference frame. The Vedic system uses the sidereal zodiac, anchored to the fixed stars, while the Western mainstream uses the tropical zodiac, anchored to the equinox point. The gap between the two frames is the ayanamsha, and understanding it is essential to reading any Jyotish chart correctly.', 'https://vyotish.com/images/blog/thumb_vedic_astro.jpg', 'Comparison of sidereal and tropical zodiac reference frames in the zodiac belt', 'published', 'en', '2026-11-09T01:00:00Z', 'Sidereal vs Tropical Zodiac: Ayanamsha | Vyotish', 'Why your Vedic and Western signs differ: the ayanamsha explained, Lahiri vs other schools, and what the sidereal frame changes for signs, houses and vargas.', 4, 'Team Vyotish', false, '5d687bb7-a5a1-4bfb-878e-93bc25dcb3d0', 'vedic-astrology-basics'),
  ('brahmasthan-and-directional-alignment-vastu-shastra', 'Brahmasthan and Directional Alignment in Classical Vastu Shastra', 'Vastu Shastra, the classical Indian discipline of dwelling, begins from a simple observation: a building sits inside a field of natural forces — sunlight, wind, water flow and the daily arc of the sun — and its wellbeing depends on how well its spaces align with those forces. At the centre of that alignment sits the Brahmasthan, the "seat of Brahma": the exact central zone of a plot or room, which tradition keeps open, quiet and unburdened. This article explains the Brahmasthan, the directional logic that surrounds it, and how both translate into practical decisions for modern homes.

## The Brahmasthan: the Lungs of a Building

In classical vastu diagrams — the Vastu Purusha Mandala of 81 or 64 squares — the central squares belong to Brahma, the creator. Everything radiates outward from this zone. Traditional practice therefore keeps the Brahmasthan free of walls, columns, staircases, heavy furniture and toilets, allowing air and light to move through the heart of the building.

The reasoning is as practical as it is symbolic. A home with an open, well-lit centre gets cross-ventilation in every wing; the courtyard houses of Kerala, Rajasthan and old Bengal are built around exactly this principle. A blocked centre, by contrast, creates dead zones of stale air and gloom in the rooms around it — what vastu reads as stagnant energy, an architect reads as poor airflow.

## The Eight Directions and Their Associations

Around the central zone, the eight directions each carry a presiding deity and an elemental character. The essentials:

- **East (Indra/Surya)** — sunrise, new beginnings; ideal for entrances, windows and morning-light rooms.
- **South-East (Agni)** — fire; the kitchen''s classical home.
- **South (Yama)** — heavy, stable; suited to storage and heavy utilities rather than main entrances.
- **South-West (Narasimha/earth)** — the heaviest corner; master bedrooms and overhead tanks, giving the building a "heavy base".
- **West (Varuna)** — waters and gains; dining and children''s study areas work well.
- **North-West (Vayu)** — air and movement; guest rooms, storage of moving things, garages.
- **North (Kubera)** — wealth and resources; treasury, study and light-filled living spaces.
- **North-East (Ishana)** — the most sacred corner; puja space, water features, and maximum openness.

The pattern behind the list is climatic: the north-east is kept light and open to catch the morning sun and the cool monsoon breezes of the subcontinent, while the south-west is loaded with mass to block the hot afternoon sun and the winds that carry dust.

![Traditional courtyard home showing open Brahmasthan and directional layout](https://vyotish.com/images/blog/thumb_vastu_courtyard.jpg)

## Directional Alignment in a Modern Home

Classical rules meet modern apartments imperfectly, but the underlying logic adapts well:

1. **Keep the centre open.** Prefer layouts where the living area, a lightwell or an uncluttered circulation space occupies the middle rather than a bathroom, staircase or heavy storage block.
2. **Load the south-west, lighten the north-east.** Put the heaviest furniture, wardrobes and store rooms to the south-west; keep bedrooms'' windows, puja corners and drinking-water points towards the north and east.
3. **Cook with the fire to the south-east** where the plan allows, or at least face east while cooking — the classical compromise used in most modern vastu consultations.
4. **Let the morning sun in.** East-facing windows and balconies are not cosmetic; they are the whole point of the east''s association with beginnings.
5. **Place water towards the north-east** — aquariums, water purifiers and plants that need light all do well in the zone tradition reserves for Ishana.

## What Vastu Is — and What It Is Not

Read as building science, vastu encodes genuine observations about ventilation, daylight, thermal mass and orientation in a hot, monsoon-prone climate. Read as superstition, it becomes a source of anxiety about "curing" every corner with objects. The classical texts themselves are far more interested in proportion, direction and openness than in purchased remedies. Where a rule cannot be followed — as in most rented flats — the honest approach is the traditional one: prioritise a clean, open centre, good morning light, and a heavy south-west, and let the rest be.

## Summary

The Brahmasthan is vastu''s idea of a building''s lungs: an open centre that lets the whole dwelling breathe, surrounded by a directional plan that loads mass where the sun is harshest and opens light where it is gentlest. Understood this way, vastu is less about ritual and more about a time-tested climate design — one that still works in a modern floor plan.', 'How natural sunlight, ventilation, and the central courtyard balance subtle energies in modern homes.', 'Vastu Shastra, the classical Indian discipline of dwelling, begins from a simple observation: a building sits inside a field of natural forces — sunlight, wind, water flow and the daily arc of the sun — and its wellbeing depends on how well its spaces align with those forces. At the centre of that alignment sits the Brahmasthan, the "seat of Brahma": the exact central zone of a plot or room, which tradition keeps open, quiet and unburdened. This article explains the Brahmasthan, the directional logic that surrounds it, and how both translate into practical decisions for modern homes.', 'https://vyotish.com/images/blog/thumb_vastu_courtyard.jpg', 'Traditional courtyard home showing open Brahmasthan and directional layout', 'published', 'en', '2026-11-05T01:00:00Z', 'Brahmasthan & Directional Vastu Explained | Vyotish', 'The Brahmasthan in Vastu Shastra: why the centre stays open, the eight directions and their uses, and practical vastu alignment for modern homes.', 4, 'Team Vyotish', false, '92e1292c-73d5-438b-9b99-99501645b736', 'vastu-architecture'),
  ('brihat-parashara-hora-shastra-foundations-of-predictive-astrology', 'Brihat Parashara Hora Shastra: Foundations of Predictive Astrology', 'Every predictive tradition in Vedic astrology traces its lineage to one colossal source: the Brihat Parashara Hora Shastra (BPHS), the treatise attributed to Maharishi Parashara. It is to Jyotish what the grammar of Panini is to Sanskrit — the foundational text from which most later systems, from medieval commentaries to modern software algorithms, derive their logic. This article surveys what the text contains, why it matters, and how a modern reader should approach it.

## What the Text Is

BPHS is presented as a dialogue between Parashara and his disciple Maitreya, transmitted across generations before being committed to writing in its known form. The surviving text runs to roughly 70–100 chapters depending on the recension, covering the full machinery of what is now called the Parashari system: the zodiac, the grahas, the bhavas, the nakshatras, planetary dignities, aspects, combinations (yogas), the divisional charts, and the dasha systems — above all the Vimshottari dasha that almost every modern prediction rests on.

Because the text reached the modern era through multiple manuscript lineages, editions differ in chapter count and in the wording of individual verses. Serious study therefore depends on published critical editions with translation and commentary rather than on loose internet excerpts.

## The Pillars the Text Lays Down

### The Grahas and Their Natures

BPHS systematises the nine grahas — Sun through Saturn, plus Rahu and Ketu — with their dignities, friendships, significations and the body parts and relationships they govern. The friendship tables and exaltation degrees used in every modern kundli tool come from this layer.

### The Twelve Bhavas

The twelve houses and their significations, the concept of house lords, and the classical judgements of strength (kendra, trikona, dusthana placements) form the interpretive backbone. The famous classification of lords — benefic lords functioning well or poorly depending on the ascendant — is developed here.

### Vargas: the Divisional Charts

The text inventories sixteen shodasavargas — including the navamsa (D9), dashamsa (D10) and shodashamsa (D16) — and prescribes which divisional chart to consult for which department of life: marriage from D9, career from D10, and so on. This is the source of the practice of "confirming" every rashi judgement in the vargas.

![Classical Sanskrit manuscript tradition behind Brihat Parashara Hora Shastra](https://vyotish.com/images/blog/thumb_ancient_scriptures.jpg)

### The Vimshottari Dasha

BPHS''s single most influential contribution is the 120-year Vimshottari cycle, in which each graha rules a fixed span and sub-spans (antardashas) keyed to the Moon''s nakshatra at birth. Every "when" question in modern Jyotish — marriage timing, career peaks, health windows — is answered through a system this text codifies.

### Yogas and Combinations

Hundreds of named combinations — Rajayogas, Pancha Mahapurusha yogas, Guru-Chandra yoga, Kemadruma and their kin — are catalogued with their formation rules. Later texts like Jataka Parijata and Phaladeepika elaborate the catalogue, but the first principles remain Parashari.

## How Modern Readers Should Approach It

1. **Choose a reputable edition.** Read a published translation with the original verses and commentary; avoid recycled fragments that drop the conditions attached to each rule.
2. **Read the conditions, not just the headline.** Most classical results carry prerequisites — the yogas that make or break them, the dignity thresholds, the dasha context. The condition clauses are where the real teaching lives.
3. **Test against real charts.** The tradition itself expects verification: take the text''s rules to charts you know well and observe which conditions carried the result.
4. **Respect the system''s own hierarchy.** BPHS repeatedly weighs a planet''s natural nature against its functional role for the specific ascendant. Learning that weighing is the essence of Parashari practice.

## Its Place in the Wider Canon

BPHS sits at the head of a family of classics: Brihat Jataka of Varahamihira (concise and rigorous), Phaladeepika of Mantreswara (practical and systematic), Jataka Parijata, Saravali, and the Jaimini Sutras (a parallel system of karaka-based reading that BPHS itself acknowledges). Together they form the canon a serious student moves through, but Parashara remains the reference point — the text later authors argue with, refine and annotate.

## Summary

The Brihat Parashara Hora Shastra is the load-bearing wall of Vedic astrology: dignities, houses, vargas, yogas and the Vimshottari dasha all stand on its foundations. Approached with a good edition, attention to conditions and honest chart testing, it turns from a forbidding ancient volume into what it was designed to be — the complete grammar of horoscopic interpretation.', 'An introduction to Maharishi Parashara''s timeless treatise on Vimshottari Dasha, Vargas, and Rajayogas.', 'Every predictive tradition in Vedic astrology traces its lineage to one colossal source: the Brihat Parashara Hora Shastra (BPHS), the treatise attributed to Maharishi Parashara. It is to Jyotish what the grammar of Panini is to Sanskrit — the foundational text from which most later systems, from medieval commentaries to modern software algorithms, derive their logic. This article surveys what the text contains, why it matters, and how a modern reader should approach it.', 'https://vyotish.com/images/blog/thumb_ancient_scriptures.jpg', 'Classical Sanskrit manuscript tradition behind Brihat Parashara Hora Shastra', 'published', 'en', '2026-11-02T01:00:00Z', 'Brihat Parashara Hora Shastra Guide | Vyotish', 'What the Brihat Parashara Hora Shastra contains: grahas, bhavas, shodasavargas, Vimshottari dasha and yogas — and how modern students should study it.', 4, 'Team Vyotish', false, '1e3d0cdb-f29c-4044-986c-1d6054128ba2', 'ancient-texts-scriptures'),
  ('vimshottari-dasha-explained-mahadasha-antardasha', 'Vimshottari Dasha Explained: Navigating Mahadasha and Antardasha', 'If the birth chart is the map, the Vimshottari dasha is the timetable. It is the system that decides *when* the promises written in a kundli are likely to deliver — which planet runs the show during which years of a life, and how the effects of each planet arrive, peak and fade. This article explains the 120-year cycle, how a person''s first dasha is determined, and how mahadasha and antardasha are read together.

## The 120-Year Cycle

Vimshottari — "of one hundred and twenty" — divides a full human span into nine unequal planetary periods. Each graha owns a fixed number of years:

| Dasha lord | Years |
|---|---|
| Ketu | 7 |
| Venus | 20 |
| Sun | 6 |
| Moon | 10 |
| Mars | 7 |
| Rahu | 18 |
| Jupiter | 16 |
| Saturn | 19 |
| Mercury | 17 |

Together they sum to exactly 120 years. The sequence always runs in this order, repeating until the span ends. The unequal lengths are not arbitrary: tradition links each span to the observable character of its lord — Venus''s long, pleasure-giving 20 years; Saturn''s heavy, formative 19; the Sun''s short, decisive 6.

## Where Your Timeline Begins

The starting point is the Moon''s nakshatra at birth. Each of the 27 nakshatras belongs to one of the nine dasha lords, and a person begins life inside the dasha of the lord owning their birth Moon''s star — with most of that period already elapsed, since the Moon can sit anywhere within the nakshatra''s 13°20′ arc.

The remaining fraction is the "balance of dasha", computed proportionally from the Moon''s exact degree. Someone born with the Moon only 1/10th into Ashwini (Ketu''s star) starts with about 7/10 of a year of Ketu dasha left; someone born near the end of the star moves almost immediately into the next lord''s period. This is why two people born on the same day can live entirely different dasha timelines.

## Mahadasha, Antardasha, Pratyantardasha

Each mahadasha subdivides into nine antardashas — sub-periods that begin with the mahadasha lord itself and then proceed through the same fixed sequence. Within an antardasha, a third layer (pratyantardasha) runs the same logic again. The reading rule is layered:

1. **The mahadasha lord sets the theme.** Its natal strength, house placement and lordships describe the decade''s dominant current.
2. **The antardasha lord chooses the scene.** Its relationship to the mahadasha lord — friend or enemy, supporting or obstructing the chart''s key points — decides how the theme plays out.
3. **Fine layers fine-tune the timing** for events with narrow windows.

A well-placed Jupiter mahadasha through a difficult Saturn antardasha behaves very differently from the same mahadasha through a Venus antardasha — same theme, different delivery.

![Vimshottari dasha timeline showing mahadasha and antardasha periods](https://vyotish.com/images/blog/thumb_dasha_periods.jpg)

## What a Dasha Actually Activates

A dasha period does not create new promises; it activates the ones the natal chart contains. The standard reading weights three factors for each period lord:

- **Its house lordships** — what the planet administers in this specific chart (a Venus ruling the 7th and 12th for a Libra ascendant speaks of partnership; the same Venus ruling the 3rd and 10th speaks of career initiative).
- **Its placement and dignity** — where it sits, in which sign, with which companions.
- **Its natural significations** — the general themes every Venus period carries, chart aside.

The classical judgement is the intersection of all three, timed through the antardasha layers. This is also why honest prediction stays humble: a dasha can only deliver what the chart supports, and a strong chart in a weak period still outperforms a weak chart in a strong one.

## Reading a Dasha Responsibly

A few disciplines separate useful dasha reading from calendar-fortune-telling:

1. **Judge the chart first.** Dashas amplify natal reality; they never replace it.
2. **Track transitions.** The junction years between mahadashas — especially into or out of Rahu–Ketu or Saturn periods — are traditionally read as rebalancing phases.
3. **Confirm with transits.** Gochar supports dasha timing; a Jupiter return during a Jupiter period reads very differently from the same return under a Saturn antardasha.
4. **Keep agency in frame.** Classical texts present dashas as currents, not verdicts — the same current can be sailed, steered or weathered.

## Summary

Vimshottari dasha is Jyotish''s clock: a 120-year planetary sequence keyed to the Moon''s birth star, unfolding in mahadasha, antardasha and finer layers. Learn the natal chart deeply, then let the timetable tell you which chapter is open — that ordering is the whole discipline.', 'How the 120-year planetary cycle activates natal promises and the timing of major life milestones.', 'If the birth chart is the map, the Vimshottari dasha is the timetable. It is the system that decides *when* the promises written in a kundli are likely to deliver — which planet runs the show during which years of a life, and how the effects of each planet arrive, peak and fade. This article explains the 120-year cycle, how a person''s first dasha is determined, and how mahadasha and antardasha are read together.', 'https://vyotish.com/images/blog/thumb_dasha_periods.jpg', 'Vimshottari dasha timeline showing mahadasha and antardasha periods', 'published', 'en', '2026-10-29T01:00:00Z', 'Vimshottari Dasha: Mahadasha & Antardasha | Vyotish', 'The Vimshottari dasha system explained: the 120-year cycle, balance of dasha from the birth Moon, antardasha layering and responsible timing of events.', 4, 'Team Vyotish', false, '0cce8062-2bb3-40fb-be9e-728489d47f00', 'dasha-planetary-periods'),
  ('ashtakoota-milan-beyond-36-points-nadi-bhakoot-navamsa', 'Ashtakoota Milan Beyond the 36-Point Score: Nadi, Bhakoot & Navamsa', 'Kundli matching in popular practice often ends at a single number: 24/36, 31/36, "good match" or "not good". But the Ashtakoota score was never meant to be a verdict on its own. Classical matchers treat the 36-gunas as one input among several — with Nadi and Bhakoot carrying special weight, well-known exceptions softening low scores, and the Navamsa charts of both partners confirming what the rashi-level table suggests. This article explains the eight kootas, what the score genuinely measures, and how an experienced reading goes beyond the number.

## The Eight Kootas in Brief

Ashtakoota compares the Moon''s nakshatra (and related attributes) of the bride and groom across eight factors, each worth a fixed maximum:

| Koota | Maximum | What it weighs |
|---|---|---|
| Varna | 1 | temperament class compatibility |
| Vashya | 2 | mutual influence and adaptability |
| Tara | 3 | auspiciousness of the birth stars to each other |
| Yoni | 4 | instinctive and physical harmony |
| Graha Maitri | 5 | friendship of the Moon-sign lords — mental rapport |
| Gana | 6 | temperament type (deva, manushya, rakshasa) |
| Bhakoot | 7 | Moon-sign positional relationship — emotional alignment |
| Nadi | 8 | physiological/genetic compatibility of the nadis |

Nadi and Bhakoot together carry 15 of the 36 points — more than forty percent — which is why a high total with a Nadi or Bhakoot dosha reads very differently from the same total without one.

## What the Score Measures — and What It Doesn''t

The Ashtakoota table is a Moon-centred comparison: it examines the minds, instincts and rhythms of the two people through the Moon''s position. It does not examine:

- the Lagnas and their lords,
- the 7th houses of each chart,
- Venus and Jupiter, the karakas of marriage,
- the strength of each partner''s own marriage significators,
- the dashas each partner will run through the marriage years.

Those factors live outside the table. This is why tradition never stops at the gunas: a 32/36 score between two charts whose 7th houses and Navamsas are weak can be a weaker marriage than a 22/36 score between charts with strong partnership pillars.

## Nadi and Bhakoot: Why Their Doshas Are Weighed Separately

### Nadi Dosha (0/8)

When both Moons fall in the same nadi (Adi, Madhya or Antya), the classical texts treat it as the most serious of the koota doshas. But the same texts attach well-known cancellations — most importantly when the Moon signs are the same but the nakshatras differ, or the nakshatras are the same while the padas differ, and for specific rashi–nakshatra pairings documented in the classical sources. A Nadi dosha without any cancellation is treated seriously; one with cancellation usually isn''t.

### Bhakoot Dosha (0/7)

Bhakoot examines the positional relationship of the two Moon signs (6/8, 7/12 and 2/12 patterns carry the dosha). Its cancellations are narrower — most classically, when the Moon-sign lords are friends to each other, the dosha is substantially mitigated.

![Kundli milan chart pair showing Ashtakoota factors and Navamsa confirmation](https://vyotish.com/images/blog/thumb_marriage_kundli.jpg)

## The Navamsa Confirmation

The D9 chart is where a modern reading earns the word "matching". Experienced matchers check:

1. **Each partner''s D9 Lagna and Venus** — the mature, post-wedding selves, not just the rashi-level picture.
2. **The 7th house and its lord in both D9s** — the actual marriage pillar of each person.
3. **Manglik status in the D9 as well as the rashi chart** — Manglik dosha from Mars is read with its own classical exceptions (Mars in own sign, exalted, or in specific houses for specific ascendants) before it is treated as a barrier.
4. **The dasha outlook of both partners** for the first decade of the marriage window under consideration.

When the koota score and the Navamsa story agree, the match reads with unusual clarity. When they disagree, the Navamsa generally wins the argument in classical practice.

## A Balanced Matching Workflow

1. Compute Ashtakoota from accurate birth data (exact time matters — Moon degree decides nakshatra and pada).
2. Note Nadi and Bhakoot status separately from the total.
3. Apply the documented cancellations before declaring a dosha.
4. Read both Lagnas, both 7th houses, Venus and Jupiter.
5. Confirm in the D9 pair, including Manglik analysis with its exceptions.
6. Weigh the dasha timeline around the proposed marriage period.
7. Report honestly: strengths, pressures, and the practical areas each partner should be aware of.

## Summary

The 36-gunas are a screening tool, not a verdict. Nadi and Bhakoot deserve their weight, cancellations deserve their due, and the Navamsa charts of both partners tell the deeper story. A match read this way honours the tradition''s actual method — which was always more careful than a single number.', 'Why experienced Jyotish scholars examine the D9 chart and planetary dignity alongside Guna Milan.', 'Kundli matching in popular practice often ends at a single number: 24/36, 31/36, "good match" or "not good". But the Ashtakoota score was never meant to be a verdict on its own. Classical matchers treat the 36-gunas as one input among several — with Nadi and Bhakoot carrying special weight, well-known exceptions softening low scores, and the Navamsa charts of both partners confirming what the rashi-level table suggests. This article explains the eight kootas, what the score genuinely measures, and how an experienced reading goes beyond the number.', 'https://vyotish.com/images/blog/thumb_marriage_kundli.jpg', 'Kundli milan chart pair showing Ashtakoota factors and Navamsa confirmation', 'published', 'en', '2026-10-24T01:00:00Z', 'Ashtakoota Milan Beyond 36 Points | Vyotish', 'Kundli matching beyond the guna score: the eight kootas, Nadi and Bhakoot doshas with their cancellations, and Navamsa confirmation for marriage matching.', 4, 'Team Vyotish', false, 'c7eb9676-5219-4371-852d-d4939513ca25', 'marriage-kundli-matching'),
  ('jupiter-in-cancer-expansive-wisdom-fourth-house-blessings', 'Jupiter in Cancer: Expansive Wisdom and Fourth-House Blessings', 'Of all the transits Jyotish watches, Guru''s passage through Karkata — Cancer — is one of the most celebrated. Cancer is the sign of Jupiter''s exaltation, the place where the great benefic operates at its strongest, and the fourth sign of the zodiac, the natural seat of home, heart, education and inner peace. Guru completed a full year-long passage through Cancer in the recent cycle (2025–2026, sidereal reckoning) and has now moved on into Leo. Looking back at that window — and carrying its lessons forward — is genuinely useful, because the themes it activated in charts remain the ones its results ripen from.

## Why Exaltation Matters

A planet in exaltation expresses its highest natural function. Jupiter''s significations are wisdom, expansion, teaching, children, wealth through righteous means, and grace (punya). In Cancer, ruled by the Moon and connected to home, mother, emotional security and the mind''s inner life, that expansion takes a distinctly nurturing shape: learning that comforts, wealth that stabilises households, spirituality that begins in the family rather than the forest.

Classical texts place Jupiter''s deep exaltation near the beginning of Cancer, and the whole sign gets the benefit. A natal Jupiter in Cancer, or a Cancer fourth house activated by the transit, reads as blessing through dwelling, education and emotional rootedness.

## The Fourth House: Guru''s Home Ground

The fourth bhava is the chart''s foundation: mother, home, property, vehicles, education and the private heart. When Jupiter transits this zone — literally for Cancer ascendants and Moon-signs, and thematically for everyone through the house Cancer occupies in their chart — the classical reading emphasises:

- harmony and growth in the household,
- auspicious beginnings for property, renovation or relocation,
- progress in study, teaching and certification,
- spiritual practice grounded in daily family life rather than retreat.

![Guru''s exaltation in Karkata depicted through lunar and celestial imagery](https://vyotish.com/images/blog/thumb_planetary_transit.jpg)

## Who Felt It Most

The transit''s clearest beneficiaries were traditionally read as:

1. **Cancer ascendants and Moon-signs** — Jupiter crossing the Lagna/Moon brings the full exalted-benefic effect to the self and mind.
2. **Charts with a strong Moon or Jupiter natally** — the transit amplifies an already-working current.
3. **Those running Jupiter or Moon dasha periods** — the gochar confirms and feeds a period whose lord is already active.

For other ascendants, the effect located itself by house: Jupiter through the ninth (for Scorpio rising, say) as fortune and dharma, through the seventh (for Capricorn rising) as partnership support — always read through that house''s own agenda.

## The Shift into Leo

With Guru now in sidereal Leo — its friend the Sun''s sign, and the fifth house of the natural zodiac — the flavour changes from nurturing to expressing: education turns toward teaching, creativity and publication; children''s matters move to the foreground; and the blessing sought is recognition and creative authority rather than domestic comfort. Readers who tracked what the Cancer window planted — a course begun, a home settled, a practice established — will find Leo asking them to show that work publicly.

## Working with an Exalted-Guru Legacy

The practical takeaway of a Jupiter-in-Cancer period is less about the year itself than about what it legitimised:

1. **Invest in foundations** — education, home, health, family bonds. Jupiter''s exaltation blesses the slow assets.
2. **Keep the dharma condition.** Jupiter''s gifts travel with righteousness: growth gained by fair means consolidates; otherwise it disperses.
3. **Log what began in that window.** Classical gochar reading treats a full Jupiter transit as planting a cycle whose fruit appears in later dasha and transit confirmations.

## Summary

Jupiter in Cancer is the zodiac''s kindest combination — the great benefic exalted in the sign of home and heart. Its recent passage rewarded foundations over flash, and its move into Leo now asks for expression. The chart-reader''s discipline stays the same in both signs: let the natal chart decide the promise, and let the transit tell you when the soil is soft.', 'What Guru''s exaltation in Karkata Rashi signifies for education, home harmony, and spiritual study.', 'Of all the transits Jyotish watches, Guru''s passage through Karkata — Cancer — is one of the most celebrated. Cancer is the sign of Jupiter''s exaltation, the place where the great benefic operates at its strongest, and the fourth sign of the zodiac, the natural seat of home, heart, education and inner peace. Guru completed a full year-long passage through Cancer in the recent cycle (2025–2026, sidereal reckoning) and has now moved on into Leo. Looking back at that window — and carrying its lessons forward — is genuinely useful, because the themes it activated in charts remain the ones its results ripen from.', 'https://vyotish.com/images/blog/thumb_planetary_transit.jpg', 'Guru''s exaltation in Karkata depicted through lunar and celestial imagery', 'published', 'en', '2026-10-19T01:00:00Z', 'Jupiter in Cancer: Exalted Guru''s Blessings | Vyotish', 'Jupiter exalted in Cancer: the fourth-house themes of home, education and inner peace, who benefits most, and the shift as Guru moves on into Leo.', 4, 'Team Vyotish', false, '31e47e14-dd2c-45ba-8bf4-c77142fe3bd4', 'planetary-transits'),
  ('twelve-rashis-elements-planetary-rulers-sidereal-divisions', 'The Twelve Rashis: Elements, Planetary Rulers, and Sidereal Divisions', 'The twelve rashis — Mesha through Meena — are the fundamental division of the sidereal zodiac in Jyotish. Every planet''s position, every house cusp, every varga ultimately resolves into a rashi, and the sign''s element, modality and planetary lord shape how anything placed in it behaves. This article gives a structured tour: what a rashi actually is, the elements and rulers, the movable–fixed–dual pattern, and how Vedic practice reads signs differently from popular Western astrology.

## What a Rashi Is (and Is Not)

A rashi is a 30-degree sector of the sidereal zodiac — the zodiac measured against the fixed stars using an ayanamsha (Lahiri''s Chitrapaksha in mainstream practice). It is *not* the same as the constellation the sector overlaps: precession has drifted the tropical zodiac roughly 24 degrees from the stellar background, so a "Virgo Sun" in the Western press is often a sidereal Leo Sun in Jyotish. The rashi is a mathematical division; its personality comes from the classical attributions below, not from the loose star-patterns behind it.

## The Four Elements (Tattvas)

The twelve rashis distribute across four elements, three signs each:

- **Fire (Agni)** — Aries, Leo, Sagittarius: initiative, energy, visibility, dharma in action.
- **Earth (Prithvi)** — Taurus, Virgo, Capricorn: substance, patience, material building, practicality.
- **Air (Vayu)** — Gemini, Libra, Aquarius: intellect, exchange, relationship, ideas.
- **Water (Jala)** — Cancer, Scorpio, Pisces: emotion, intuition, depth, dissolution and renewal.

## Planetary Rulers

Each rashi is owned by one of the seven classical grahas (with the nodes owning two):

| Rashi | Lord |
|---|---|
| Aries (Mesha) | Mars |
| Taurus (Vrishabha) | Venus |
| Gemini (Mithuna) | Mercury |
| Cancer (Karka) | Moon |
| Leo (Simha) | Sun |
| Virgo (Kanya) | Mercury |
| Libra (Tula) | Venus |
| Scorpio (Vrishchika) | Mars (Ketu co-ruled in tradition) |
| Sagittarius (Dhanu) | Jupiter |
| Capricorn (Makara) | Saturn |
| Aquarius (Kumbha) | Saturn (Rahu co-ruled in tradition) |
| Pisces (Meena) | Jupiter |

The lord is the rashi''s "manager": wherever the sign falls in a chart, its lord carries the results. Sign strength is therefore always read jointly with the lord''s condition — a fact that separates Vedic reading from sign-only systems.

![The zodiac wheel showing twelve rashis with elements and planetary rulers](https://vyotish.com/images/blog/solar-image-f046a1.jpg)

## Movable, Fixed, Dual

The rashis also split by modality:

- **Movable (Chara)** — Aries, Cancer, Libra, Capricorn: initiating, restless, pioneering. Movable signs favour beginnings and travel.
- **Fixed (Sthira)** — Taurus, Leo, Scorpio, Aquarius: sustaining, determined, resistant to change. Fixed signs favour endurance and consolidation.
- **Dual (Dvisvabhava)** — Gemini, Virgo, Sagittarius, Pisces: adaptable, balancing, dual-natured. Dual signs favour learning, trade and adjustment.

Combined with elements this produces twelve distinct temperaments — e.g. movable-fire (Aries) versus fixed-fire (Leo) versus dual-fire (Sagittarius) — which is why classical texts insist on both attributes together, never the element alone.

## Odd–Even and Other Classical Attributes

Signs alternate odd (male) and even (female), carry day or night strength, and rise by different modes (head-first, side-wise, backward) in the classical Sirsha classification. These attributes matter most in muhurta and in fine judgement — for example, even signs are preferred for matters of home and family in electional work.

## Reading Rashis the Vedic Way

Three placements carry the sign-reading load, and they answer different questions:

1. **Lagna (ascendant)** — the body and life-direction; its lord''s condition steers the whole chart.
2. **Chandra rashi (Moon sign)** — the mind and emotional default; the basis for nakshatra, dasha and most matching work.
3. **Surya rashi (Sun sign)** — the soul''s orientation and vitality; far less dominant in Jyotish than in popular Western astrology.

A common beginner error is reading the Sun sign as the whole personality. In Parashari practice the Lagna and Moon carry more interpretive weight, and every rashi judgement is subordinate to the planets actually placed in it and to their lords.

## Summary

The twelve rashis are Jyotish''s coordinate system: 30-degree sidereal sectors, each coloured by element, modality and a planetary lord. Learn the grid — element, ruler, modality, classical attributes — and every chart, transit and muhurta you read afterwards has a stable frame to stand on.', 'An astronomical and classical Jyotish guide to Mesha through Meena, their Tattvas, and Lagna significations.', 'The twelve rashis — Mesha through Meena — are the fundamental division of the sidereal zodiac in Jyotish. Every planet''s position, every house cusp, every varga ultimately resolves into a rashi, and the sign''s element, modality and planetary lord shape how anything placed in it behaves. This article gives a structured tour: what a rashi actually is, the elements and rulers, the movable–fixed–dual pattern, and how Vedic practice reads signs differently from popular Western astrology.', 'https://vyotish.com/images/blog/solar-image-f046a1.jpg', 'The zodiac wheel showing twelve rashis with elements and planetary rulers', 'published', 'en', '2026-10-14T01:00:00Z', 'The Twelve Rashis: Elements & Rulers | Vyotish', 'A structured guide to the twelve rashis: tattvas, planetary lords, movable–fixed–dual modalities and how Lagna, Moon and Sun signs differ in Vedic reading.', 4, 'Team Vyotish', false, '6ad6bcde-b662-49b2-b83d-d6a7c791d400', 'zodiac-signs-rashis'),
  ('saturn-transit-in-pisces-karmic-shifts-across-twelve-rashis', 'Saturn Transit in Pisces: Karmic Shifts Across All Twelve Rashis', 'Shani''s slow transit through Meena — Pisces — is the defining slow movement of 2025–2027 in Vedic astrology. Saturn entered sidereal Pisces in late March 2025 and, at roughly two and a half years per sign, shapes the whole period through mid-2027 (with its familiar retrograde pauses inside the sign). For a graha that classical texts call the lord of karma, time, discipline and consequence, a change of sign is never cosmetic: it redeploys Saturn''s pressure and Saturn''s rewards across the entire zodiac. This article explains what the Pisces transit means, why Sade Sati dominates the conversation, and how each rising sign can work with it dharmically.

## Shani: the Karmic Auditor

Saturn''s role in Jyotish is structural, not emotional. It governs time itself, longevity, labour, service, limits, and the honest accounting of past effort. A Saturn transit delivers wherever it passes: it slows what is unformed, disciplines what is undisciplined, and consolidates what has been built on genuine work. Classical tradition is consistent on one point — Shani rewards the diligent and audits the careless; the transit is a burden only to structures that could not bear weight anyway.

## Pisces: the Last Sign Meets the Last Teacher

Meena is Jupiter''s water sign: the sign of dissolution, compassion, imagination and moksha. Saturn moving through it presses on the softest territory of the zodiac — beliefs, imagination, sleep, spiritual practice, and the endings that prepare new beginnings. The classical reading of this combination is a reality-check on the inner life: meditation taught through restlessness, faith matured through doubt, imagination disciplined into teachable form. For charts with placements in Pisces, and for Pisces ascendants and Moon-signs, the passage is personal.

## Sade Sati: the Phase Everyone Asks About

Sade Sati is the seven-and-a-half-year window when Saturn transits the 12th, 1st and 2nd signs from the natal Moon. Saturn in Pisces is the middle chapter of that arc for three Moon-signs:

- **Pisces Moon** — Saturn sits on the natal Moon itself: the peak phase, demanding steady habits, health discipline and emotional patience.
- **Aquarius Moon** — the second-from-Moon phase: pressures on family, finances and household duty as Saturn reads the 2nd house from the Moon.
- **Aries Moon** — the window opens: Saturn in the 12th from the Moon brings the classic first-phase themes of expenditure, sleep disturbance and quiet restructuring.

Those outside these three signs experience the transit by house — Saturn through the house Pisces occupies in the chart — which is read through that house''s own agenda under Saturn''s audit.

![Shani''s slow transit through Meena rashi depicted in a starry sky](https://vyotish.com/images/blog/thumb_planetary_transit.jpg)

## Reading the Transit by Rising Sign — the Practical Frame

The honest way to read any transit is: natal promise first, transit second. With that said, the traditional house-based frame for this passage runs:

1. **Fire rising signs (Aries, Leo, Sagittarius)** — Saturn audits respectively the twelfth (rest, expenditure), eighth (transformation, shared resources) and fifth (children, creativity, study) houses: slowdowns that repay patience and honesty.
2. **Earth rising signs (Taurus, Virgo, Capricorn)** — the eleventh, seventh and fourth houses respectively: gains that need re-earning, partnerships that need structure, home matters that need patience.
3. **Air rising signs (Gemini, Libra, Aquarius)** — the tenth, sixth and first houses respectively: career discipline, health and service, and for Aquarius the Lagna itself under the audit.
4. **Water rising signs (Cancer, Scorpio, Pisces)** — the ninth, fifth and first houses respectively: dharma tested and matured, and the Sade Sati chapter noted above.

These are currents, not verdicts. A chart with a strong Saturn, or a dasha period whose lord cooperates with Saturn, experiences the same passage as consolidation rather than strain.

## The Dharmic Way to Work with Shani

The tradition''s remedies for Saturn are famously practical — they aim attention at the very things Saturn rules:

- **Discipline over anxiety**: fixed routines for sleep, work and health do more than any object purchased against fear.
- **Service (seva)**: Saturdays associated with Saturn classically favour service to the elderly, workers and the disadvantaged.
- **Traditional practices**: recitation of Hanuman Chalisa, sesame-oil lamps and daana on Saturdays are the standard folk observances; they are harmless, meaningful anchors for intention.
- **No fear decisions**: the classical texts present Saturn as a teacher whose results follow effort. Decisions made from transit-panic are the one error the transit itself punishes.

## Summary

Saturn''s Pisces transit is a two-and-a-half-year audit of imagination, faith and unfinished structure — peaking for Pisces Moons, opening and closing Sade Sati for Aries and Aquarius Moons, and pressing a specific house for everyone else. Read the natal chart first, keep the discipline Saturn respects, and the karmic shift becomes exactly what classical Jyotish always said it was: construction, not punishment.', 'A classical Parashari breakdown of Shani Gochar in Meena Rashi, Sade Sati phases, and practical Dharma-aligned remedies for each Lagna.', 'Shani''s slow transit through Meena — Pisces — is the defining slow movement of 2025–2027 in Vedic astrology. Saturn entered sidereal Pisces in late March 2025 and, at roughly two and a half years per sign, shapes the whole period through mid-2027 (with its familiar retrograde pauses inside the sign). For a graha that classical texts call the lord of karma, time, discipline and consequence, a change of sign is never cosmetic: it redeploys Saturn''s pressure and Saturn''s rewards across the entire zodiac. This article explains what the Pisces transit means, why Sade Sati dominates the conversation, and how each rising sign can work with it dharmically.', 'https://vyotish.com/images/blog/thumb_planetary_transit.jpg', 'Shani''s slow transit through Meena rashi depicted in a starry sky', 'published', 'en', '2026-11-20T01:00:00Z', 'Saturn Transit in Pisces: Sade Sati & Rashis | Vyotish', 'Shani gochar in Meena 2025–2027: Sade Sati phases for Pisces, Aquarius and Aries Moons, house-wise effects for every rising sign and dharma-aligned remedies.', 4, 'Team Vyotish', true, '20df4940-ec59-43b7-bf73-3f12f34c05ce', 'planetary-transits')
) AS v(slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_slug)
JOIN blog_categories c ON c.slug = v.category_slug
WHERE NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.slug = v.slug);

-- 3. Hindi drafts (headline + image only; bodies stay empty until owner-authored; publish-guarded).
INSERT INTO blog_posts (slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_id)
SELECT v.slug, v.title, v.content_md, v.excerpt, v.intro_md, v.featured_image_url, v.alt_text, v.status::text, v.lang::text, v.publish_at::timestamptz,
       v.seo_title, v.seo_description, v.reading_minutes::integer, v.author_name, v.is_featured::boolean, v.translation_group_id::uuid, c.id
FROM (VALUES
  ('रोहिणी-नक्षत्र-वृद्धि-और-सृजनशीलता-का-तारा', 'रोहिणी नक्षत्र: वृद्धि और सृजनशीलता का तारा', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_nakshatra_stars.jpg', 'Rohini''s region of the night sky with the bright star Aldebaran among the constellations', 'draft', 'hi', NULL, 'Rohini Nakshatra: Star of Growth and Creativity | Vyotish', 'Rohini nakshatra meaning, its four padas, Moon-in-Rohini charts, muhurat use and practical ways to work with its fertile, creative energy.', NULL, 'Team Vyotish', false, 'b0989a13-f4ef-4467-bb30-2912253dd428', 'nakshatra-astrology'),
  ('जन्म-कुंडली-में-लग्न-और-लग्नेश-का-महत्व-कैसे-समझें', 'जन्म कुंडली में लग्न और लग्नेश का महत्व कैसे समझें', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_kundli_chart.jpg', 'Janma Kundli chart diagram with ascendant, houses and planetary placements', 'draft', 'hi', NULL, 'How to Read the Lagna Chart: Ascendant & Houses | Vyotish', 'Step-by-step Janma Kundli reading: Lagna and its lord, the twelve bhavas, Shad Bala strength checks, navamsa confirmation and common beginner mistakes.', NULL, 'Team Vyotish', false, 'eb24aee9-3ed0-4c01-a6aa-8516c6a2e67a', 'kundli-birth-chart'),
  ('पंचांग-के-पाँच-अंग-तिथि-वार-नक्षत्र-योग-और-करण-का-परिचय', 'पंचांग के पाँच अंग: तिथि, वार, नक्षत्र, योग और करण का परिचय', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_panchang_moon.jpg', 'Moon phase and nakshatra calculation shown against the lunar calendar', 'draft', 'hi', NULL, 'Five Limbs of Panchang: Tithi to Karana | Vyotish', 'What panchang means: tithi, vara, nakshatra, yoga and karana explained, with how the five limbs combine for festivals, muhurat and daily planning.', NULL, 'Team Vyotish', false, '7b66e059-d5ee-4f13-8dad-479e6b6cdd12', 'panchang-hindu-calendar'),
  ('चल-और-निरयण-राशि-ज्योतिष-में-अयनांश-क्यों-मायने-रखता-है', 'चल और निरयण राशि: ज्योतिष में अयनांश क्यों मायने रखता है', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_vedic_astro.jpg', 'Comparison of sidereal and tropical zodiac reference frames in the zodiac belt', 'draft', 'hi', NULL, 'Sidereal vs Tropical Zodiac: Ayanamsha | Vyotish', 'Why your Vedic and Western signs differ: the ayanamsha explained, Lahiri vs other schools, and what the sidereal frame changes for signs, houses and vargas.', NULL, 'Team Vyotish', false, '5d687bb7-a5a1-4bfb-878e-93bc25dcb3d0', 'vedic-astrology-basics'),
  ('वास्तु-शास्त्र-में-ब्रह्मस्थान-और-दिशात्मक-संतुलन', 'वास्तु शास्त्र में ब्रह्मस्थान और दिशात्मक संतुलन', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_vastu_courtyard.jpg', 'Traditional courtyard home showing open Brahmasthan and directional layout', 'draft', 'hi', NULL, 'Brahmasthan & Directional Vastu Explained | Vyotish', 'The Brahmasthan in Vastu Shastra: why the centre stays open, the eight directions and their uses, and practical vastu alignment for modern homes.', NULL, 'Team Vyotish', false, '92e1292c-73d5-438b-9b99-99501645b736', 'vastu-architecture'),
  ('बृहत्पाराशर-होरा-शास्त्र-फलित-ज्योतिष-की-नींव', 'बृहत्पाराशर होरा शास्त्र: फलित ज्योतिष की नींव', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_ancient_scriptures.jpg', 'Classical Sanskrit manuscript tradition behind Brihat Parashara Hora Shastra', 'draft', 'hi', NULL, 'Brihat Parashara Hora Shastra Guide | Vyotish', 'What the Brihat Parashara Hora Shastra contains: grahas, bhavas, shodasavargas, Vimshottari dasha and yogas — and how modern students should study it.', NULL, 'Team Vyotish', false, '1e3d0cdb-f29c-4044-986c-1d6054128ba2', 'ancient-texts-scriptures'),
  ('विंशोत्तरी-दशा-महादशा-और-अंतर्दशा-को-समझना', 'विंशोत्तरी दशा: महादशा और अंतर्दशा को समझना', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_dasha_periods.jpg', 'Vimshottari dasha timeline showing mahadasha and antardasha periods', 'draft', 'hi', NULL, 'Vimshottari Dasha: Mahadasha & Antardasha | Vyotish', 'The Vimshottari dasha system explained: the 120-year cycle, balance of dasha from the birth Moon, antardasha layering and responsible timing of events.', NULL, 'Team Vyotish', false, '0cce8062-2bb3-40fb-be9e-728489d47f00', 'dasha-planetary-periods'),
  ('अष्टकूट-मिलान-केवल-36-गुण-से-आगे-नाड़ी-भकूट-और-नवमांश', 'अष्टकूट मिलान केवल 36 गुण से आगे: नाड़ी, भकूट और नवमांश', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_marriage_kundli.jpg', 'Kundli milan chart pair showing Ashtakoota factors and Navamsa confirmation', 'draft', 'hi', NULL, 'Ashtakoota Milan Beyond 36 Points | Vyotish', 'Kundli matching beyond the guna score: the eight kootas, Nadi and Bhakoot doshas with their cancellations, and Navamsa confirmation for marriage matching.', NULL, 'Team Vyotish', false, 'c7eb9676-5219-4371-852d-d4939513ca25', 'marriage-kundli-matching'),
  ('कर्क-राशि-में-गुरु-विस्तारशील-ज्ञान-और-चौथे-भाव-का-आशीर्वाद', 'कर्क राशि में गुरु: विस्तारशील ज्ञान और चौथे भाव का आशीर्वाद', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_planetary_transit.jpg', 'Guru''s exaltation in Karkata depicted through lunar and celestial imagery', 'draft', 'hi', NULL, 'Jupiter in Cancer: Exalted Guru''s Blessings | Vyotish', 'Jupiter exalted in Cancer: the fourth-house themes of home, education and inner peace, who benefits most, and the shift as Guru moves on into Leo.', NULL, 'Team Vyotish', false, '31e47e14-dd2c-45ba-8bf4-c77142fe3bd4', 'planetary-transits'),
  ('बारह-राशियाँ-तत्व-ग्रह-स्वामी-और-निरयण-विभाजन', 'बारह राशियाँ: तत्व, ग्रह स्वामी और निरयण विभाजन', '', NULL, NULL, 'https://vyotish.com/images/blog/solar-image-f046a1.jpg', 'The zodiac wheel showing twelve rashis with elements and planetary rulers', 'draft', 'hi', NULL, 'The Twelve Rashis: Elements & Rulers | Vyotish', 'A structured guide to the twelve rashis: tattvas, planetary lords, movable–fixed–dual modalities and how Lagna, Moon and Sun signs differ in Vedic reading.', NULL, 'Team Vyotish', false, '6ad6bcde-b662-49b2-b83d-d6a7c791d400', 'zodiac-signs-rashis'),
  ('मीन-राशि-में-शनि-का-गोचर-बारहों-राशियों-के-लिए-कर्मिक-बदलाव', 'मीन राशि में शनि का गोचर: बारहों राशियों के लिए कर्मिक बदलाव', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_planetary_transit.jpg', 'Shani''s slow transit through Meena rashi depicted in a starry sky', 'draft', 'hi', NULL, 'Saturn Transit in Pisces: Sade Sati & Rashis | Vyotish', 'Shani gochar in Meena 2025–2027: Sade Sati phases for Pisces, Aquarius and Aries Moons, house-wise effects for every rising sign and dharma-aligned remedies.', NULL, 'Team Vyotish', false, '20df4940-ec59-43b7-bf73-3f12f34c05ce', 'planetary-transits'),
  ('अश्विनी-से-रेवती-तक-27-नक्षत्रों-का-स्वरूप-और-ज्योतिषीय-प्रभाव', 'अश्विनी से रेवती तक: 27 नक्षत्रों का स्वरूप और ज्योतिषीय प्रभाव', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_nakshatra_stars.jpg', '27 नक्षत्र मंडल — चंद्रमा की गति पर आधारित नक्षत्र चक्र', 'draft', 'hi', NULL, '27 नक्षत्र: अश्विनी से रेवती तक | व्योतिष', '27 नक्षत्रों के स्वरूप, देवता, पद और ज्योतिषीय प्रभाव का परिचय — अश्विनी से रेवती तक चंद्रमा के मंडल की संपूर्ण यात्रा।', NULL, 'Team Vyotish', false, 'f41a98c5-7620-461c-9726-0b220bd976ae', 'nakshatra-astrology')
) AS v(slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_slug)
JOIN blog_categories c ON c.slug = v.category_slug
WHERE NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.slug = v.slug);

-- 4. Reconciliation batch (2026-11-28): five further EN articles plus their HI
-- draft twins. These rows were applied to the live database directly during
-- the blog-redesign session and are recorded here so a fresh environment
-- reproduces the final state. Idempotent: guarded by slug existence, and HI
-- rows stay DRAFT with empty bodies (owner authors + publishes via admin).
INSERT INTO blog_posts (slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_id)
SELECT v.slug, v.title, v.content_md, v.excerpt, v.intro_md, v.featured_image_url, v.alt_text, v.status::text, v.lang::text, v.publish_at::timestamptz,
       v.seo_title, v.seo_description, v.reading_minutes::integer, v.author_name, v.is_featured::boolean, v.translation_group_id::uuid, c.id
FROM (VALUES
  ('choghadiya-abhijit-muhurat-everyday-decisions', 'How to Use Choghadiya & Abhijit Muhurat for Everyday Decisions', '## Small windows, big tradition

Most muhurat literature is aimed at weddings and griha pravesh. But most real decisions are smaller: signing a contract, starting a journey, a first client meeting. For these, the tradition keeps two lightweight, computation-friendly tools: the **choghadiya** — eight rolling segments of the day — and the **Abhijit muhurat**, the mid-day window considered auspicious even on otherwise neutral days.

Both derive from the same two instants: true local sunrise and sunset. That makes them exactly the kind of quantity an engine can compute per city — see [muhurat](/muhurat) and the [panchang](/panchang).

## How choghadiya segments are formed

The daylight span (sunrise to sunset) is divided into **eight equal parts**, and the night span into eight more. Because day-length changes through the year, a day-choghadiya in June is longer than one in December — the segments breathe with the season instead of staying fixed on the clock.

Each segment carries one of seven names, set by its ruling planet:

| Choghadiya | Ruling tone | Traditional use |
| --- | --- | --- |
| Amrit | Nectar — best | Begin anything important |
| Shubh | Auspicious | Good beginnings, purchases |
| Labh | Gain | Business, contracts, investment |
| Char | Movement | Travel, change, routine work |
| Rog | Disease | Avoid for auspicious starts |
| Kaal | Time/death | Avoid for auspicious starts |
| Udveg | Anxiety | Avoid for auspicious starts |

The seven names cycle in a weekday-specific order: every weekday opens its day with a fixed choghadiya and the sequence repeats around it. Printed panchangs list the order; our panchang pages compute the live sequence from your city''s sunrise and sunset.

## The practical reading

- Start significant, positive work in **Amrit, Shubh or Labh**.
- Use **Char** for journeys and routine activity — movement is its theme.
- Avoid **Rog, Kaal and Udveg** for beginnings; traditions differ on how strictly, but all agree these are the weaker windows.
- Night choghadiyas follow the same names on a shifted cycle and are read the same way.

## Abhijit muhurat — the daily safety net

Divide the daylight span into fifteen equal parts; the **eighth** is Abhijit, centred near local solar noon. At the equinoxes (a roughly 12-hour day) it runs about 48 minutes, shrinking or stretching with the season as day-length changes.

Abhijit''s traditional status is unusual: it is considered auspicious on every weekday — a general-purpose window when no other muhurat has been chosen. Some traditions except Wednesday, holding Abhijit weak then; where sources differ, we say so rather than pick a side. It remains unsuitable for a few specific acts (marriage among them, per most texts) — for those, a purpose-computed muhurat is the honest answer.

## Computation over folklore

Both tools reduce cleanly to arithmetic: sunrise, sunset, division, weekday ruling. Nothing in a choghadiya depends on guesswork, which is why they survive engine-driven scrutiny. Use them as lightweight default windows for everyday timing, and treat the big-moment muhurats as their own computed exercise.', 'The eight choghadiya segments and the Abhijit muhurat, derived from true local sunrise and sunset — which windows favour beginnings, journeys and contracts, and how the engine computes them.', NULL, 'https://vyotish.com/images/blog/thumb_dasha_periods.jpg', 'Daytime Choghadiya and Abhijit muhurat time slots', 'published', 'en', '2026-11-12T01:00:00+00:00', NULL, NULL, 5, 'Team Vyotish', false, '8de6a5d9-1583-4ab9-9539-2736c25266e1', 'muhurat-auspicious-timing'),
  ('demystifying-manglik-dosha', 'Demystifying Manglik Dosha: Myths, Reality & True Exceptions', '## What "Manglik" actually means mechanically

In a kundli, Manglik (Mangal) dosha is one specific positional claim: **Mars occupies one of a short list of houses from the ascendant** — classically the 1st, 2nd, 4th, 7th, 8th or 12th — counted in the sidereal zodiac with whole-sign houses. That is the entire computation. It is not a curse, not a diagnosis, and not a verdict on a person; it is a placement flag that classical texts associate with friction in the significations those houses carry — most prominently marriage (7th) and domestic life (4th).

Because it is a placement flag, it is checkable: generate your [kundli](/kundli) and see exactly which house Mars occupies, with the ayanamsha shown.

## Why those houses?

Each flagged house touches a domain of life that Mars'' fiery, assertive temperament can disturb when unrefined:

| House from lagna | Signification Mars can strain | Classical concern |
| --- | --- | --- |
| 1st | Self, temperament | Impulsive or dominating presence |
| 2nd | Family, speech | Sharp speech, family friction |
| 4th | Home, mother, comfort | Domestic unrest |
| 7th | Marriage, partnership | Conflict in the partnership itself |
| 8th | Longevity, in-laws, shared assets | Health and shared-resource friction |
| 12th | Expenditure, distant places | Expenses, separation-type significations |

The dosha''s reputation comes from the 7th and 8th rows — marriage and longevity are the most emotionally loaded domains, so the flag got amplified far beyond its classical weight.

## The exceptions the classics actually give

The same classical tradition that lists the dosha also lists cancellations. Well-established ones:

- **Mars in its own sign (Mesha, Vrishchika) or exalted (Makara)**: Mars behaves as a dignified planet, and the dosha flag is traditionally reduced or nullified for the house concerned.
- **Jupiter''s aspect on Mars**: Jupiter aspecting Mars (5th, 7th or 9th from Jupiter) is a standard softener in classical practice.
- **Mutual cancellation**: if both charts carry Manglik placement, the flag is traditionally considered balanced — this is exactly what [kundli matching](/matching) evaluates, rather than rejecting a match on one flag alone.
- **Reference-point differences**: some traditions read the dosha from the Moon (Chandra Manglik) or Venus instead of, or in addition to, the lagna, and the house list itself varies slightly between schools. Different reference points can give different answers — a genuine tradition-dependent reading, not a contradiction.

## Myths the classics do not support

A fear-driven industry has added rules with little textual grounding:

- *"A Manglik marriage causes the partner''s death"* — classical texts describe friction and health strains, not deterministic fatality. No classical source supports the death claim.
- *"The dosha expires after age 28"* — widely quoted, not found in the core texts. Age alone does not move Mars.
- *"Every Manglik needs a puja or kumbh-vivah"* — remedies are tradition-specific counselling choices, not engine-computable facts; Vyotish does not sell fear.

## What the engine computes — and what it leaves honest

Vyotish''s engine computes Mars'' sidereal longitude, places it in whole-sign houses from the lagna, and reports the placement plus the standard cancellations it can check (sign dignity, Jupiter aspect). What it deliberately does **not** compute is fate: whether a placement "will" harm a marriage is interpretation, and interpretation belongs to tradition and the astrologer, stated with proportion. Exact arithmetic, honest interpretation — that division of labour is the whole design.

## How matching handles it

In [guna milan](/matching), the Manglik check is one input among several, evaluated in both charts together. A single flag in one chart — especially with dignified Mars or Jupiter''s aspect — does not outweigh the rest of the matching picture. If a tool tells you otherwise, or prices a "remedy" on the spot, treat that as a commercial signal, not an astrological one.', 'What Manglik dosha actually computes — Mars in houses 1, 2, 4, 7, 8 or 12 — the cancellations the classics give, and the fear-based myths that have no textual grounding.', NULL, 'https://vyotish.com/images/blog/thumb_marriage_kundli.jpg', 'Birth charts prepared for Manglik dosha analysis', 'published', 'en', '2026-11-15T01:00:00+00:00', NULL, NULL, 8, 'Team Vyotish', false, '087a0311-7216-4b86-9ea0-57a4164b5e8c', 'kundli-birth-chart'),
  ('how-the-vedic-panchang-works', 'How the Vedic Panchang Works: Tithi, Nakshatra, Yoga and Karana', '## What a panchang actually is

A panchang is the traditional Hindu almanac of the day. The word means "five limbs" (pancha + anga): **tithi**, **nakshatra**, **yoga**, **karana** and the **vara** (weekday). Each limb is a reading of where the Moon and Sun sit against the sky at a given moment, expressed in the way classical Indian astronomy measures the sky.

The key idea is that every limb is *computed*, not guessed. Vyotish derives all five from planetary longitudes calculated with modern ephemeris science, converted into the sidereal zodiac with the Lahiri ayanamsha.

## Tithi — the Moon-Sun distance

A tithi is one-thirtieth of the synodic month: the time the Moon takes to gain exactly 12 degrees of separation from the Sun. Fifteen tithis carry the Moon from new moon to full moon (the bright half, shukla paksha), and fifteen more return it to new moon (the dark half, krishna paksha).

To find today''s tithi the engine computes the angular difference `Moon - Sun`, divides by 12, and reads the index in the classical list: Pratipada, Dwitiya, Tritiya and so on up to Purnima (full) or Amavasya (new).

## Nakshatra — the Moon''s mansion

The zodiac is divided into 27 nakshatras of exactly 13°20'' each, starting from Ashwini at the vernal point. The Moon''s sidereal longitude, divided by 13°20'', names the running nakshatra. Each nakshatra also has a *pada* (quarter) of 3°20'', which is why the panchang can report both "Moon in Rohini" and "Rohini pada 2" — and why the same numbering underpins the birth-star used in kundli matching.

## Yoga and Karana — the finer subdivisions

- **Yoga** adds the Sun and Moon longitudes and divides the sum into 27 parts. The thirteenth, Vyaghata, and similar "harsh" yogas are flagged in traditional calendars for caution.
- **Karana** halves a tithi: eleven karanas repeat eight times across the lunar month, plus four fixed ones at the joints. There are sixty karanas in every synodic month.

## Why sunrise matters

All of the above boundaries are instants of time — but a *day* in the panchang runs from sunrise to sunrise, not midnight. That is why the same date can show different tithis in Delhi and New York: the engine always evaluates which limb is running **at local sunrise** for your city. This is exactly what the [city panchang pages](/panchang) do, using IANA timezones and precise sunrise equations.

## Reading a panchang day sensibly

| Limb | What it answers |
| --- | --- |
| Tithi | Where are we in the lunar month? |
| Nakshatra | Which lunar mansion does the Moon occupy? |
| Yoga | What is the combined Sun+Moon arc? |
| Karana | Which half-tithi is running now? |
| Vara | Which weekday (planetary ruler) is it? |

Treat the panchang as a precise astronomical calendar first. Auspiciousness judgements (muhurta) build on top of it — and those belong to tradition and the astrologer, not to the arithmetic. That division of labour is deliberate: Vyotish computes the limbs exactly and leaves interpretation honest.', 'The five limbs of the panchang — tithi, nakshatra, yoga, karana and vara — explained from the arithmetic up: how Vyotish computes each from sidereal longitudes and local sunrise.', NULL, 'https://vyotish.com/images/blog/thumb_panchang_moon.jpg', 'Vedic panchang almanac with tithi and nakshatra timings', 'published', 'en', '2026-11-19T18:49:05.878809+00:00', NULL, NULL, 4, 'Team Vyotish', false, '85688adf-83d6-4c8a-8f08-d35eacd00fa9', 'panchang-hindu-calendar'),
  ('the-twelve-rashis-a-computation-first-introduction', 'The Twelve Rashis: A Computation-First Introduction', '## Signs as divisions, not personalities

The twelve rashis (Mesha, Vrishabha, Mithuna, Karka, Simha, Kanya, Tula, Vrishchika, Dhanu, Makara, Kumbha, Meena) are, before anything else, **equal 30-degree divisions of the sidereal zodiac**. When a kundli says "Moon in Karka", it is making a precise positional claim: the Moon''s sidereal longitude lies between 90° and 120° from the fixed reference point.

That reference point is what separates Vedic from Western tropical astrology. Vyotish uses the **Lahiri ayanamsha** — the offset between the moving equinox and the fixed stellar frame — which currently runs a little over 24 degrees. The same planet can sit in a different sign in the two systems for that reason alone.

## The three qualities and four elements

Classical texts group the rashis two ways:

- **Elements** — fire (Mesha, Simha, Dhanu), earth (Vrishabha, Kanya, Makara), air (Mithuna, Tula, Kumbha), water (Karka, Vrishchika, Meena).
- **Modalities** — movable (chara), fixed (sthira) and dual (dwiswabhava), cycling through the zodiac in order.

These groupings are descriptive scaffolding for interpretation; the computation underneath is always the same longitude arithmetic.

## Lords of the signs

Each rashi is ruled by a graha: Sun (Simha), Moon (Karka), Mars (Mesha, Vrishchika), Mercury (Mithuna, Kanya), Jupiter (Dhanu, Meena), Venus (Vrishabha, Tula) and Saturn (Makara, Kumbha). Rahu and Ketu, the lunar nodes, own no sign but colour the signs they occupy in a chart.

The lordship mapping matters far beyond the sign itself — it is what the classical system uses to connect planets to houses in a kundli, which is exactly what our [free kundli tool](/kundli) computes.

## Where the ascendant fits

The lagna (ascendant) is the rashi rising on the eastern horizon at the birth moment, computed from the local sidereal time. It changes roughly every two hours, which is why accurate birth time matters so much in Vedic practice. A ten-minute error can move the lagna; the Moon, which spends about 2.5 days in a sign, is far more forgiving.

## What the sign does and does not tell you

| Question | Sun sign alone | Full chart |
| --- | --- | --- |
| Where was the Sun at birth? | Yes | Yes |
| Which house does the Sun own and occupy? | No | Yes |
| Dasha periods and transits? | No | Yes |
| Compatibility (guna milan)? | Partly | Yes |

Newspaper horoscopes compress all of this to the Sun sign. The Vedic tradition, and Vyotish, start from the **Moon sign (rashi)** and the lagna instead — which is why the [daily horoscope](/horoscope) pages are organised by rashi, not by tropical month.

## Try it with real numbers

Every claim in this article is checkable: generate your [kundli](/kundli) to see your sidereal positions, or use the [rashi calculator](/calculators/rashi) to find your Moon sign from birth details. The arithmetic is transparent and the results are yours to interpret.', 'What the twelve rashis really are under the hood: equal 30-degree sidereal divisions, the Lahiri ayanamsha offset, sign lords, and why Vedic astrology reads the Moon sign first.', NULL, 'https://vyotish.com/images/blog/solar-image-f046a1.jpg', 'Sidereal zodiac wheel with the twelve rashis', 'published', 'en', '2026-11-19T18:49:05.878809+00:00', NULL, NULL, 5, 'Team Vyotish', false, '2839b6ea-e0c5-4418-a4ca-10a00f4426d4', 'vedic-astrology-basics'),
  ('why-the-vedic-day-begins-at-sunrise', 'Why Does the Vedic Day Begin at Sunrise Rather Than Midnight?', '## Two definitions of a day

Most of the modern world counts a day from midnight — a civil convention fixed by law and time zones. The Vedic calendar counts it from **sunrise**, an astronomical event that happens at a different minute in every city and shifts a little every day of the year.

That one difference explains a lot of "why does my panchang disagree with that app" moments: a date, a tithi, a festival day — all of them are anchored to the sunrise at *your* location, not to the calendar page.

## Ahoratra — the day-and-night whole

Classical time-keeping (the Surya Siddhanta tradition) treats the **ahoratra** — "day-and-night" — as one continuous unit running from sunrise to the next sunrise. The daylight span (sunrise to sunset) and the night span (sunset to the next sunrise) are the two halves of one whole.

Everything the panchang labels "today" — tithi, nakshatra, yoga, karana, vara — belongs to the ahoratra that *began at this morning''s sunrise*. If a tithi ends at 3 a.m., it counts as today''s tithi only if it is still running at sunrise; the tithi running at the next sunrise is what tomorrow''s calendar shows.

## Why the vara changes at sunrise, not midnight

The weekday (vara) is named after the planet ruling the first hour after sunrise. The first hour of a Sunday belongs to the Sun, so the whole ahoratra until the next sunrise is "Sunday" — even though the civil clock may have called it Saturday for the hours after midnight. A planetary day therefore starts before or after the civil date changes, which is why traditional muhurat work never mixes the two clocks.

## Sunrise is a computation, not a lookup

Sunrise is the instant the Sun''s upper limb appears above the horizon as seen from your spot on Earth. To compute it, an engine must account for:

- the **semi-diameter** of the solar disc (about 16 arc-minutes),
- atmospheric **refraction** near the horizon (about 34 arc-minutes), which lifts the apparent Sun,
- the standard convention that sunrise begins when the Sun''s centre is about **50 arc-minutes below** the geometric horizon,
- your **latitude and longitude**, which set both the time of sunrise and its daily drift, and
- the **IANA time zone** (including historical daylight-saving shifts) that maps the instant back to clock time.

Two cities an hour apart by clock can share one sunrise; two cities on the same longitude can still see different sunrise times. This is why every sunrise-anchored value on Vyotish is computed per city — the same arithmetic that powers our [city panchang pages](/panchang).

## What this changes in practice

| Situation | Midnight calendar | Sunrise (panchang) calendar |
| --- | --- | --- |
| Tithi for a vrat | The tithi running at 00:00 | The tithi running at sunrise |
| Weekday for a muhurat | Changes at 00:00 | Changes at local sunrise |
| Festival date | One fixed civil date | City-specific civil date |

A festival like Ekadashi or Karva Chauth can therefore fall on a different Gregorian date in Delhi and New York — not because the tradition differs, but because the two cities began their ahoratra at different instants.

## The arithmetic is the point

None of this is mysticism — it is geometry. The panchang is a precise astronomical calendar whose "day" is defined by a physical event rather than a legal convention. Vyotish computes every limb of the day from sidereal longitudes and true local sunrise, so the reading you see is the reading your sky supports. Auspiciousness judgements build on top of that foundation — see [muhurat](/muhurat) for how we apply it.', 'Why the Vedic day runs sunrise to sunrise — the ahoratra, the planetary day-lord, and the horizon geometry (semi-diameter, refraction) that makes every panchang reading city-specific.', NULL, 'https://vyotish.com/images/blog/thumb_vedic_astro.jpg', 'Sunrise over the horizon marking the Vedic day''s start', 'published', 'en', '2026-11-18T01:00:00+00:00', NULL, NULL, 6, 'Team Vyotish', false, '95d63f97-e6a6-40e6-a268-677641cfa26e', 'panchang-hindu-calendar'),
  ('वैदिक-पंचांग-कैसे-काम-करता-है-तिथि-नक्षत्र-योग-और-करण', 'वैदिक पंचांग कैसे काम करता है: तिथि, नक्षत्र, योग और करण', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_panchang_moon.jpg', 'तिथि और नक्षत्र समय के साथ वैदिक पंचांग पत्र', 'draft', 'hi', NULL, NULL, NULL, 4, 'Team Vyotish', false, '85688adf-83d6-4c8a-8f08-d35eacd00fa9', 'panchang-hindu-calendar'),
  ('बारह-राशियाँ-एक-गणना-प्रथम-परिचय', 'बारह राशियाँ: एक गणना-प्रथम परिचय', '', NULL, NULL, 'https://vyotish.com/images/blog/solar-image-f046a1.jpg', 'बारह राशियों के साथ निरयण राशि चक्र', 'draft', 'hi', NULL, NULL, NULL, 5, 'Team Vyotish', false, '2839b6ea-e0c5-4418-a4ca-10a00f4426d4', 'vedic-astrology-basics'),
  ('वैदिक-दिन-सूर्योदय-से-क्यों-शुरू-होता-है-आधी-रात-क्यों-नहीं', 'वैदिक दिन सूर्योदय से क्यों शुरू होता है, आधी रात से क्यों नहीं?', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_vedic_astro.jpg', 'क्षितिज पर सूर्योदय, वैदिक दिन का आरंभ', 'draft', 'hi', NULL, NULL, NULL, 6, 'Team Vyotish', false, '95d63f97-e6a6-40e6-a268-677641cfa26e', 'panchang-hindu-calendar'),
  ('मांगलिक-दोष-भ्रांतियाँ-वास्तविकता-और-सही-अपवाद', 'मांगलिक दोष का रहस्य: भ्रांतियाँ, वास्तविकता और सही अपवाद', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_marriage_kundli.jpg', 'मांगलिक दोष विश्लेषण के लिए तैयार जन्म कुंडलियाँ', 'draft', 'hi', NULL, NULL, NULL, 8, 'Team Vyotish', false, '087a0311-7216-4b86-9ea0-57a4164b5e8c', 'kundli-birth-chart'),
  ('चौघड़िया-और-अभिजीत-मुहूर्त-रोज़मर्रा-के-निर्णयों-के-लिए', 'चौघड़िया और अभिजीत मुहूर्त का उपयोग रोज़मर्रा के निर्णयों के लिए कैसे करें', '', NULL, NULL, 'https://vyotish.com/images/blog/thumb_dasha_periods.jpg', 'दिन के चौघड़िया और अभिजीत मुहूर्त समय खंड', 'draft', 'hi', NULL, NULL, NULL, 5, 'Team Vyotish', false, '8de6a5d9-1583-4ab9-9539-2736c25266e1', 'muhurat-auspicious-timing')
) AS v(slug, title, content_md, excerpt, intro_md, featured_image_url, alt_text, status, lang, publish_at, seo_title, seo_description, reading_minutes, author_name, is_featured, translation_group_id, category_slug)
JOIN blog_categories c ON c.slug = v.category_slug
WHERE NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.slug = v.slug);

-- 5. Pair the five pre-redesign articles with their HI twins explicitly. On the
-- live DB these rows predate block 4 (whose WHERE NOT EXISTS guard skips them),
-- so the group assignment from the session must be recorded here too.
UPDATE blog_posts SET translation_group_id='85688adf-83d6-4c8a-8f08-d35eacd00fa9' WHERE slug='how-the-vedic-panchang-works' AND translation_group_id IS NULL;
UPDATE blog_posts SET translation_group_id='2839b6ea-e0c5-4418-a4ca-10a00f4426d4' WHERE slug='the-twelve-rashis-a-computation-first-introduction' AND translation_group_id IS NULL;
UPDATE blog_posts SET translation_group_id='95d63f97-e6a6-40e6-a268-677641cfa26e' WHERE slug='why-the-vedic-day-begins-at-sunrise' AND translation_group_id IS NULL;
UPDATE blog_posts SET translation_group_id='087a0311-7216-4b86-9ea0-57a4164b5e8c' WHERE slug='demystifying-manglik-dosha' AND translation_group_id IS NULL;
UPDATE blog_posts SET translation_group_id='8de6a5d9-1583-4ab9-9539-2736c25266e1' WHERE slug='choghadiya-abhijit-muhurat-everyday-decisions' AND translation_group_id IS NULL;
