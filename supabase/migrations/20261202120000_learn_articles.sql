-- 20261202120000: Learn CMS (S27, owner request 2026-12-02) — the Learn section
-- moves from a static Astro content collection to Supabase + API + Admin
-- (mirroring blog_posts), with EN↔HI bilingual pairs.
-- Seed: 7 English articles VERBATIM from frontend/src/content/learn/*.md
-- (published, full bodies) + 7 Hindi twins (published, Hindi title + topic
-- highlight, EMPTY body → the frontend renders noindex placeholders until the
-- owner writes each body in Admin; publishing a filled body flips it to
-- indexed automatically via has_body).
-- EN and HI twins share the SAME slug (owner decision), so the unique index is
-- per-language. No triggers (D3) — updated_at is owned by the backend, as for
-- blog_posts. Whole migration is re-runnable (local double-apply QA).

create table if not exists public.learn_articles (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null,
  lang                 text not null default 'en' check (lang in ('en', 'hi')),
  translation_group_id uuid, -- EN↔HI pairing; sibling lookups use it
  title                text not null,
  description          text not null default '', -- topic highlight (hub card + article lede)
  content_md           text not null default '', -- may be empty on published HI highlights
  sort_order           integer not null default 0,
  status               text not null default 'draft'
                       check (status in ('draft', 'published', 'archived')),
  seo_title            text,
  seo_description      text,
  canonical_url        text,
  og_image_url         text,
  reading_minutes      integer check (reading_minutes is null or reading_minutes >= 0),
  author_id            uuid, -- admin user id; not FK to profiles (editorial flow, like blog_posts)
  deleted_at           timestamptz, -- soft delete
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.learn_articles enable row level security;

drop policy if exists "learn_articles_public_read" on public.learn_articles;
create policy "learn_articles_public_read" on public.learn_articles
  for select using (status = 'published' and deleted_at is null);

drop policy if exists "learn_articles_staff_all" on public.learn_articles;
create policy "learn_articles_staff_all" on public.learn_articles
  for all using (public.admin_role_rank(auth.uid()) >= 3)
  with check (public.admin_role_rank(auth.uid()) >= 3);

-- EN and HI pairs share the SAME slug (owner decision) — uniqueness per lang.
create unique index if not exists learn_articles_lang_slug_key
  on public.learn_articles (lang, slug) where deleted_at is null;
-- one sibling per language inside a translation group
create unique index if not exists learn_articles_group_lang_key
  on public.learn_articles (translation_group_id, lang)
  where translation_group_id is not null and deleted_at is null;
create index if not exists learn_articles_public_idx
  on public.learn_articles (lang, status, sort_order) where deleted_at is null;
create index if not exists learn_articles_group_idx
  on public.learn_articles (translation_group_id) where translation_group_id is not null;

-- ---------------------------------------------------------------------------
-- Seed: 7 EN articles verbatim + 7 HI title/highlight twins (empty bodies).
-- Fixed translation_group_id UUIDs pair each EN row with its HI twin.
-- reading_minutes pre-computed with the backend's readingMinutes()
-- (ceil(words/200), min 1) so admin/API display honest values from day one.
-- ---------------------------------------------------------------------------

insert into public.learn_articles
  (slug, lang, translation_group_id, title, description, content_md, sort_order, status, reading_minutes)
select v.slug, 'en', v.group_id::uuid, v.title, v.description, v.body,
       v.sort_order, 'published', v.reading_minutes::integer
from (values
  ('the-12-rashis', 'c1a7e001-4b2d-4e8f-9a01-5f6c7d8e9001',
   'The 12 Rashis — Moon Signs in Vedic Astrology',
   'The twelve sidereal signs of Vedic astrology: their lords, elements, temperaments and what your Rashi actually means.',
   $md$In Vedic astrology the zodiac is **sidereal** — anchored to the fixed stars via the Lahiri
ayanamsha — and the sign the **Moon** occupied at birth is your **Rashi**, the primary
reference for rashiphal (predictions), matching and most remedial advice. The Western
"sun sign" plays a smaller role in Jyotish.

## The twelve signs at a glance

| #   | Rashi                | Lord    | Element | Nature  |
| --- | -------------------- | ------- | ------- | ------- |
| 1   | Mesha (Aries)        | Mars    | Fire    | Movable |
| 2   | Vrishabha (Taurus)   | Venus   | Earth   | Fixed   |
| 3   | Mithuna (Gemini)     | Mercury | Air     | Dual    |
| 4   | Karka (Cancer)       | Moon    | Water   | Movable |
| 5   | Simha (Leo)          | Sun     | Fire    | Fixed   |
| 6   | Kanya (Virgo)        | Mercury | Earth   | Dual    |
| 7   | Tula (Libra)         | Venus   | Air     | Movable |
| 8   | Vrishchika (Scorpio) | Mars    | Water   | Fixed   |
| 9   | Dhanu (Sagittarius)  | Jupiter | Fire    | Movable |
| 10  | Makara (Capricorn)   | Saturn  | Earth   | Movable |
| 11  | Kumbha (Aquarius)    | Saturn  | Air     | Fixed   |
| 12  | Meena (Pisces)       | Jupiter | Water   | Dual    |

## What the classification means

- **Element** colours the temperament: fire signs initiate with energy, earth signs
  consolidate with patience, air signs connect through ideas, water signs feel and adapt.
- **Movable / fixed / dual** describes how a sign spends its energy — starting, holding,
  or mediating. Charts with many movable signs respond fast to change; fixed signs
  persevere; dual signs negotiate.
- **The lord** of your Rashi becomes a lifelong anchor planet — its strength and
  placement (computed on the [Free Kundli](/kundli) page) says much about how the
  mind processes experience.

## Moon sign vs Sun sign

The Moon governs _manas_ — the mind, emotions, and everyday fortune. That is why
Vedic dasha periods start from the Moon's nakshatra and why rashiphal is Moon-sign
based. Your Sun sign still exists (it appears in the kundli like any other graha), but
it describes outer vitality and recognition rather than the felt life.

## How to find your Rashi

Use the [Rashi Calculator](/calculators/rashi) with your birth date, time and place —
it also returns your nakshatra and pada, which matter for matching and dashas. For
the full picture — Lagna, houses, Navamsha and current Vimshottari dasha — generate
the [free kundli](/kundli).$md$, 1, 3),
  ('navagraha-nine-grahas', 'c1a7e002-4b2d-4e8f-9a02-5f6c7d8e9002',
   'Navagraha — The Nine Grahas of Jyotish',
   'Sun to Ketu: what each of the nine grahas signifies, rules and strengthens in a Vedic chart.',
   $md$Jyotish works with **nine grahas (Navagraha)**: the seven visible bodies — Surya (Sun),
Chandra (Moon), Mangala (Mars), Budha (Mercury), Guru (Jupiter), Shukra (Venus), Shani
(Saturn) — plus the two lunar nodes, Rahu and Ketu. The nodes are not physical bodies but
the mathematical intersection points of the Moon's orbit with the ecliptic; classical
Jyotish treats them as full grahas because their effect on a chart is unmistakable.
The outer planets (Uranus, Neptune, Pluto) are not part of the classical scheme.

## What each graha signifies

- **Surya (Sun)** — soul, father, authority, vitality, government. Rules Leo.
- **Chandra (Moon)** — mind, mother, emotions, the everyday fortune of the felt life.
  Rules Cancer. The dasha timeline begins from the Moon's nakshatra.
- **Mangala (Mars)** — energy, courage, siblings, property, conflict when afflicted.
  Rules Aries and Scorpio. Its 1/2/4/7/8/12-house placement is the **Manglik** check
  ([Mangal Dosha tool](/calculators/mangal-dosha)).
- **Budha (Mercury)** — speech, analysis, commerce, learning. Rules Gemini and Virgo.
- **Guru (Jupiter)** — wisdom, dharma, children, expansion, protection. Rules
  Sagittarius and Pisces; exalted in Cancer.
- **Shukra (Venus)** — love, beauty, art, comfort, partnership. Rules Taurus and Libra;
  exalted in Pisces.
- **Shani (Saturn)** — discipline, delay, longevity, karma rendered slowly and fairly.
  Rules Capricorn and Aquarius. Its transit around the Moon sign is **Sade Sati**
  ([Sade Sati tool](/calculators/sade-sati)).
- **Rahu (north node)** — hunger, foreign things, technology, sudden rise; amplifies
  whatever it touches. Its hemming of all grahas produces **Kaal Sarp Yoga**
  ([Kaal Sarp tool](/calculators/kaal-sarp)).
- **Ketu (south node)** — detachment, moksha, past-life skill, sudden insight and
  dissolution.

## Natural friendship

The grahas have standing friendships and enmities that colour every reading: Sun,
Moon, Mars and Jupiter form the "gentle lord" camp; Mercury, Venus and Saturn the
"subtle lord" camp. Mercury treats none as a true enemy; the Moon has none at all —
in the Graha-Maitri koota of [matching](/matching), a Moon-lord pairing always scores
well.

## Strength is contextual

A graha is strong when it sits in its own or exaltation sign, in a good house, unafflicted
and unburnt by the Sun (combustion). The same graha behaves differently in D1 versus
Navamsha ([divisional charts](/calculators/karakas)). Vyotish computes every graha's
exact sidereal longitude — sign, nakshatra, pada, retrogression — so conclusions rest
on precise positions, not sun-sign approximations.$md$, 2, 2),
  ('the-27-nakshatras', 'c1a7e003-4b2d-4e8f-9a03-5f6c7d8e9003',
   'The 27 Nakshatras — Lunar Mansions',
   'The Moon''s path divides into 27 nakshatras of 13°20′ each — the deepest identity layer of a Vedic chart.',
   $md$The zodiac divides into **27 nakshatras** (lunar mansions), each exactly **13°20′** wide.
Where the rashis describe broad temperament, the nakshatra of the Moon at birth —
the **janma nakshatra** — is the finer identity layer that drives Vimshottari dasha,
matching and many muhurat rules. Each nakshatra has four **padas** (quarters of 3°20′).

## The list

| Nakshatra         | Span (sidereal)                     | Lord    |
| ----------------- | ----------------------------------- | ------- |
| Ashwini           | 0°00′–13°20′ Aries                  | Ketu    |
| Bharani           | 13°20′–26°40′ Aries                 | Venus   |
| Krittika          | 26°40′ Aries–10°00′ Taurus          | Sun     |
| Rohini            | 10°00′–23°20′ Taurus                | Moon    |
| Mrigashira        | 23°20′ Taurus–6°40′ Gemini          | Mars    |
| Ardra             | 6°40′–20°00′ Gemini                 | Rahu    |
| Punarvasu         | 20°00′ Gemini–3°20′ Cancer          | Jupiter |
| Pushya            | 3°20′–16°40′ Cancer                 | Saturn  |
| Ashlesha          | 16°40′–30°00′ Cancer                | Mercury |
| Magha             | 0°00′–13°20′ Leo                    | Ketu    |
| Purva Phalguni    | 13°20′–26°40′ Leo                   | Venus   |
| Uttara Phalguni   | 26°40′ Leo–10°00′ Virgo             | Sun     |
| Hasta             | 10°00′–23°20′ Virgo                 | Moon    |
| Chitra            | 23°20′ Virgo–6°40′ Libra            | Mars    |
| Swati             | 6°40′–20°00′ Libra                  | Rahu    |
| Vishakha          | 20°00′ Libra–3°20′ Scorpio          | Jupiter |
| Anuradha          | 3°20′–16°40′ Scorpio                | Saturn  |
| Jyeshtha          | 16°40′–30°00′ Scorpio               | Mercury |
| Mula              | 0°00′–13°20′ Sagittarius            | Ketu    |
| Purva Ashadha     | 13°20′–26°40′ Sagittarius           | Venus   |
| Uttara Ashadha    | 26°40′ Sagittarius–10°00′ Capricorn | Sun     |
| Shravana          | 10°00′–23°20′ Capricorn             | Moon    |
| Dhanishta         | 23°20′ Capricorn–6°40′ Aquarius     | Mars    |
| Shatabhisha       | 6°40′–20°00′ Aquarius               | Rahu    |
| Purva Bhadrapada  | 20°00′ Aquarius–3°20′ Pisces        | Jupiter |
| Uttara Bhadrapada | 3°20′–16°40′ Pisces                 | Saturn  |
| Revati            | 16°40′–30°00′ Pisces                | Mercury |

The lord cycle repeats a fixed order — Ketu, Venus, Sun, Moon, Mars, Rahu, Jupiter,
Saturn, Mercury — which is exactly the **Vimshottari dasha** sequence and its year
lengths (7, 20, 6, 10, 7, 18, 16, 19, 17 years).

## Why nakshatras matter

- **Dasha**: the balance of dasha at birth is computed from how far the Moon had
  travelled through its nakshatra — see your own timeline on the
  [kundli page](/kundli).
- **Matching**: Gana (temperament), Yoni and Nadi — three of the eight
  [Ashtakoota kootas](/matching) — are read purely from the two janma nakshatras.
- **Daily panchang**: the Moon's nakshatra window appears on every
  [city panchang](/panchang) with its exact start and end instants.

## Find yours

The [Nakshatra calculator](/calculators/nakshatra) returns your janma nakshatra
and pada from your birth details.$md$, 3, 3),
  ('the-12-houses', 'c1a7e004-4b2d-4e8f-9a04-5f6c7d8e9004',
   'The 12 Houses — Bhavas of the Vedic Chart',
   'Whole-sign houses in Jyotish: what each of the twelve bhavas governs, from self and wealth to moksha.',
   $md$A Vedic chart places the twelve **bhavas (houses)** over the twelve rashis starting from
the **Lagna** — the sidereal sign rising on the eastern horizon at your birth moment.
Vyotish uses the classical **whole-sign house system**: the Lagna's sign is house 1,
and each following sign is the next house. The Lagna anchors everything; two people
born hours apart can share a Moon sign yet differ completely by rising sign.

## What each house governs

1. **Tanu (self)** — body, vitality, character, the head of the chart.
2. **Dhana (wealth)** — earnings, family, speech, accumulated assets.
3. **Sahaja (courage)** — siblings, communication, short journeys, effort.
4. **Sukha (home)** — mother, property, education, inner peace, conveyances.
5. **Putra (children)** — progeny, intellect, creativity, past-life merit.
6. **Shatru (enemies)** — illness, debts, competition, service; also daily work.
7. **Kalatra (partnership)** — spouse, marriage, business partners, the "other".
8. **Ayu (longevity)** — longevity, transformation, inheritance, the occult.
9. **Dharma (fortune)** — father, guru, dharma, long journeys, grace.
10. **Karma (career)** — profession, status, public action, authority.
11. **Labha (gains)** — income streams, networks, elder siblings, fulfilment of desire.
12. **Moksha (liberation)** — loss, foreign lands, retreat, liberation, sleep.

## Angular, succedent, cadent

Houses 1, 4, 7, 10 are the **kendras (angles)** — pillars of visible life. Houses
2, 5, 8, 11 follow as **panaparas**; 3, 6, 9, 12 as **apoklimas**. The trikona houses
1, 5, 9 carry fortune; the 6, 8, 12 trio (dusthanas) brings struggle but also
growth through service, transformation and release.

## House = sign + lord + occupants

A bhava is never read in isolation: its **sign**, the **condition of its lord**
(where that lord sits and how strong it is), and the **grahas placed in it** together
produce the verdict. Manglik analysis, for example, checks Mars in houses 1, 2, 4, 7,
8 and 12 from the Lagna — and also from the Moon and Venus — with classical
cancellations ([Mangal Dosha tool](/calculators/mangal-dosha)).

## Start from your Lagna

The [Free Kundli](/kundli) computes your Lagna to the minute, places all nine grahas
in whole-sign houses and renders both North-Indian and South-Indian charts.$md$, 4, 2),
  ('panchang-limbs-and-yogas', 'c1a7e005-4b2d-4e8f-9a05-5f6c7d8e9005',
   'Panchang — The Five Limbs and the Yogas',
   'Tithi, Vaar, Nakshatra, Yoga and Karana: the five limbs that make a day auspicious or inauspicious.',
   $md$**Panchang** means "five limbs" — the five classical attributes that define any Vedic
day: **Tithi** (lunar day), **Vaar** (weekday), **Nakshatra** (the Moon's mansion),
**Yoga** (Sun–Moon combination) and **Karana** (half-tithi). Choosing an auspicious
moment means choosing a moment whose limbs favour the activity — the foundation of
every [muhurat](/muhurat).

## The five limbs

- **Tithi** — the Moon–Sun elongation divided into 30 lunar days (12° each). The
  15 Shukla (waxing) tithis run from Pratipada to Purnima; the 15 Krishna (waning)
  from Pratipada to Amavasya. Each tithi has a classical suitability — e.g. Ekadashi
  for vrata, Purnima for full-moon observances.
- **Vaar** — the weekday, ruled by the day's planetary lord (Sun for Ravivara,
  Moon for Somavara, Mars, Mercury, Jupiter, Venus, Saturn in order). Each vaar
  carries its own Rahu Kaal segment ([city panchang](/panchang)).
- **Nakshatra** — the Moon's current lunar mansion, with start and end instants.
- **Yoga** — (Sun longitude + Moon longitude) ÷ 13°20′ gives 27 yogas from
  Vishkambha to Vaidhriti. Their nature ranges from auspicious (Siddhi, Shubha,
  Siddha) to testing (Vyatipata, Vaidhriti, Parigha, Shula).
- **Karana** — half of a tithi; sixty karanas per month built from eleven names —
  seven movable (Bava, Balava, Kaulava, Taitila, Gara, Vanija, Vishti) cycling eight
  times, plus four fixed ones at the boundaries. Vishti (Bhadra) is avoided for
  auspicious beginnings.

## Inauspicious day-segments

Within the daylight portion of each vaar, classical proportional tables give the
windows of **Rahu Kaal**, **Yamaganda** and **Gulika** — segments where new
beginnings are traditionally avoided. Vyotish computes these to the minute for your
city.

## Auspicious windows

The **Abhijit muhurta** (the middle eighth of the day, centred on solar noon) and
**Brahma muhurta** (96→48 minutes before sunrise) are universally favourable windows
on every [panchang page](/panchang). For a chosen activity, the
[muhurat finder](/muhurat) scores candidate windows across all limbs.

## Hindu month and Samvat

Panchang also names the lunar month — Amanta and Purnimanta systems — with the paksha,
adhika (leap month) flag, and the running **Vikram** and **Shaka** Samvat years,
all computed live in the engine.$md$, 5, 2),
  ('doshas-in-the-chart', 'c1a7e006-4b2d-4e8f-9a06-5f6c7d8e9006',
   'Doshas in the Chart — Mangal, Sade Sati, Kaal Sarp and Friends',
   'What Vedic doshas actually are, the classical cancellation rules, and how to read them without panic.',
   $md$**Dosha** literally means "fault" or "imbalance" — a configuration in a chart that
traditionally requires attention. A dosha is a starting point for analysis, never a
verdict; every classical dosha carries known cancellation rules, and Vyotish computes
the mathematics honestly (with verification status) so that no tool of ours ever sells
fear.

## Manglik dosha (Mangal dosha)

Mars in houses 1, 2, 4, 7, 8 or 12 — counted from the **Lagna, the Moon and Venus** —
marks the classical Manglik check. Cancellations are equally classical: Mars in its
own signs (Aries, Scorpio) or exaltation (Capricorn) nullifies the dosha, and a
Manglik–Manglik pairing is traditionally considered mutually cancelled. The
[Mangal Dosha tool](/calculators/mangal-dosha) evaluates all three reference points
and states the cancellation reason when it applies.

## Sade Sati

Saturn's transit of the 12th, 1st and 2nd signs from the natal Moon lasts roughly
**7.5 years** in three phases. Phase boundaries and windows are computed from
Saturn's actual sidereal ingress — for an Aquarius Moon, the current window runs
2020–2028. Sade Sati is a period of consolidation and reordering, not a curse;
classical guidance favours discipline, service and steady effort through it.
Check your phase on the [Sade Sati tool](/calculators/sade-sati).

## Kaal Sarp yoga

When all seven grahas are hemmed within one Rahu–Ketu axis, the chart carries Kaal
Sarp yoga — twelve named variants by Rahu's house (Anant, Kulit, Vasuki … Sheshnag).
Its intensity and even its dosha-status is debated between schools; Vyotish reports
the configuration and its axis without dramatising it
([Kaal Sarp tool](/calculators/kaal-sarp)).

## Reading any dosha without panic

1. **Look for the cancellation** first — most doshas have them.
2. **Weigh the whole chart** — a strong Jupiter, benefic Lagna lord, or supportive
   dasha changes outcomes far more than a single configuration.
3. **Prefer action to fear** — dosha prescriptions are remedial and optional; nothing
   in Jyotish mandates anxiety or expensive "fixes".

That is Vyotish's editorial line across every calculator: show the mathematics, cite
the classical rule, stay clear of fear-selling, and never monetise anxiety.$md$, 6, 2),
  ('vimshottari-dasha', 'c1a7e007-4b2d-4e8f-9a07-5f6c7d8e9007',
   'Vimshottari Dasha — Your Planetary Timeline',
   'How the 120-year Vimshottari dasha cycle maps your life into planetary periods, from the Moon''s nakshatra lord.',
   $md$The **Vimshottari dasha** is the most widely used planetary timeline in Jyotish: a
**120-year cycle** divided among the nine grahas, beginning from the lord of the
nakshatra the Moon occupied at birth. The sequence is fixed — Ketu, Venus, Sun, Moon,
Mars, Rahu, Jupiter, Saturn, Mercury — with periods of **7, 20, 6, 10, 7, 18, 16, 19
and 17 years** respectively.

## How the timeline starts

The Moon's exact position inside its janma nakshatra determines the **balance** of
that nakshatra lord's period at birth. If the Moon had traversed half of Rohini
(lord Moon), the birth begins mid-way through a 10-year Moon dasha. That residual
period runs first, and the remaining periods follow the fixed sequence for a
hundred years and more — every graha's turn returns on schedule.

## Mahadasha and antardasha

Each **mahadasha** (major period) subdivides proportionally into nine
**antardashas** (sub-periods), each further into pratyantardashas. Within a single
Jupiter mahadasha, for example, you experience Jupiter–Jupiter, Jupiter–Saturn,
Jupiter–Mercury … in fixed order and length. The kundli page prints your full
mahadasha table with end dates, computed from the Moon's longitude.

## Reading a period

A graha's period behaves like the graha itself: its natural significations (Venus —
relationship and comfort; Saturn — discipline and delay; Jupiter — learning and
expansion), **multiplied by its role in your chart** — the houses and signs it
owns, where it sits, and how strong it is. The same Venus dasha reads very
differently for a Libra Lagna (Venus as Lagna lord) than for a Sagittarius Lagna.

## What dasha is not

It is not fate on rails: dasha frames _emphasis_. Classical practice always reads a
period against the whole chart and against the ongoing transits — Saturn's Sade Sati
([check yours](/calculators/sade-sati)) or Jupiter's current gochar
([transits tool](/calculators/transits)) — before drawing conclusions.

Generate your full kundli with the dasha table on the [Free Kundli page](/kundli).$md$, 7, 2)
) as v(slug, group_id, title, description, body, sort_order, reading_minutes)
where not exists (
  select 1 from public.learn_articles t
  where t.slug = v.slug and t.lang = 'en' and t.deleted_at is null
);

-- Hindi twins: same slug, same translation_group_id, Hindi title + topic
-- highlight, EMPTY body. has_body=false until the owner writes the body in
-- Admin → the frontend keeps these noindex and out of the sitemap until then.
insert into public.learn_articles
  (slug, lang, translation_group_id, title, description, content_md, sort_order, status)
select v.slug, 'hi', v.group_id::uuid, v.title, v.description, '', v.sort_order, 'published'
from (values
  ('the-12-rashis', 'c1a7e001-4b2d-4e8f-9a01-5f6c7d8e9001',
   '12 राशियाँ — वैदिक ज्योतिष में चंद्र राशि',
   'वैदिक ज्योतिष की बारह साइडरियल राशियाँ — उनके स्वामी, तत्त्व, स्वभाव और आपकी राशि का वास्तविक अर्थ।', 1),
  ('navagraha-nine-grahas', 'c1a7e002-4b2d-4e8f-9a02-5f6c7d8e9002',
   'नवग्रह — ज्योतिष के नौ ग्रह',
   'सूर्य से केतु तक — वैदिक कुंडली में नौ ग्रह क्या दर्शाते हैं, क्या शासित करते हैं और क्या मजबूत करते हैं।', 2),
  ('the-27-nakshatras', 'c1a7e003-4b2d-4e8f-9a03-5f6c7d8e9003',
   '27 नक्षत्र — चंद्र भवन',
   'चंद्रमा का पथ 27 नक्षत्रों में बँटा है — प्रत्येक 13°20′; जन्म कुंडली की सबसे सूक्ष्म पहचान की परत।', 3),
  ('the-12-houses', 'c1a7e004-4b2d-4e8f-9a04-5f6c7d8e9004',
   '12 भाव — वैदिक कुंडली के घर',
   'ज्योतिष के बारह भाव — आत्मा और धन से लेकर मोक्ष तक, प्रत्येक भाव क्या दर्शाता है।', 4),
  ('panchang-limbs-and-yogas', 'c1a7e005-4b2d-4e8f-9a05-5f6c7d8e9005',
   'पंचांग — पाँच अंग और योग',
   'तिथि, वार, नक्षत्र, योग और करण — वे पाँच अंग जो किसी दिन को शुभ या अशुभ बनाते हैं।', 5),
  ('doshas-in-the-chart', 'c1a7e006-4b2d-4e8f-9a06-5f6c7d8e9006',
   'कुंडली के दोष — मांगलिक, साढ़े साती, काल सर्प और अन्य',
   'वैदिक दोष वास्तव में क्या हैं, शास्त्रीय निवारण के नियम, और बिना भय के दोष को कैसे समझें।', 6),
  ('vimshottari-dasha', 'c1a7e007-4b2d-4e8f-9a07-5f6c7d8e9007',
   'विंशोत्तरी दशा — आपकी ग्रह काल रेखा',
   '120 वर्ष का विंशोत्तरी चक्र जन्म नक्षत्र से आपके जीवन को ग्रह कालों में कैसे बाँटता है।', 7)
) as v(slug, group_id, title, description, sort_order)
where not exists (
  select 1 from public.learn_articles t
  where t.slug = v.slug and t.lang = 'hi' and t.deleted_at is null
);
