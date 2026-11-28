-- 0021: Blog redesign — category expansion (18 categories) + article EN/HI groundwork.
-- Existing 4 categories renamed IN PLACE (IDs preserved so blog_posts.category_id FKs stay valid);
-- 14 new categories inserted; blog_posts gains EN/HI translation + editorial columns.

-- 1. blog_posts: translation + editorial columns
ALTER TABLE blog_posts
  ADD COLUMN IF NOT EXISTS translation_group_id uuid,
  ADD COLUMN IF NOT EXISTS author_name text,
  ADD COLUMN IF NOT EXISTS intro_md text,
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reading_minutes_override integer CONSTRAINT blog_posts_reading_override_chk CHECK (reading_minutes_override IS NULL OR reading_minutes_override >= 0);

CREATE INDEX IF NOT EXISTS blog_posts_translation_group_idx
  ON blog_posts (translation_group_id) WHERE translation_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS blog_posts_lang_status_idx
  ON blog_posts (lang, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS blog_posts_featured_idx
  ON blog_posts (is_featured) WHERE deleted_at IS NULL AND status = 'published';

-- 2. blog_categories: Hindi slug + icon + enable/disable
ALTER TABLE blog_categories
  ADD COLUMN IF NOT EXISTS slug_hi text,
  ADD COLUMN IF NOT EXISTS icon text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS blog_categories_slug_hi_key
  ON blog_categories (slug_hi) WHERE slug_hi IS NOT NULL;

-- 3. Rename the 4 original categories in place (IDs/UUIDs preserved)
UPDATE blog_categories SET
  slug = 'vedic-astrology-basics', name = 'Vedic Astrology Basics',
  name_hi = 'वैदिक ज्योतिष की मूल बातें', slug_hi = 'वैदिक-ज्योतिष-की-मूल-बातें',
  icon = 'menu_book', display_order = 1, is_active = true,
  description = 'Foundations of Jyotish: what Vedic astrology is, how it differs from Western systems, and the core principles every seeker should know first.'
WHERE slug = 'basics';

UPDATE blog_categories SET
  slug = 'kundli-birth-chart', name = 'Kundli & Birth Chart',
  name_hi = 'कुंडली एवं जन्म पत्रिका', slug_hi = 'कुंडली-एवं-जन्म-पत्रिका',
  icon = 'grid_on', display_order = 2, is_active = true,
  description = 'Learn to read a Janma Kundli — the ascendant, twelve houses, planetary strength and the interpretive logic that turns a chart into insight.'
WHERE slug = 'kundli-science';

UPDATE blog_categories SET
  slug = 'panchang-hindu-calendar', name = 'Panchang & Hindu Calendar',
  name_hi = 'पंचांग एवं हिंदू कैलेंडर', slug_hi = 'पंचांग-एवं-हिंदू-कैलेंडर',
  icon = 'calendar_month', display_order = 3, is_active = true,
  description = 'The five limbs of the Vedic almanac — tithi, vara, nakshatra, yoga and karana — and how they organise daily time, festivals and observance.'
WHERE slug = 'panchang-guides';

UPDATE blog_categories SET
  slug = 'muhurat-auspicious-timing', name = 'Muhurat & Auspicious Timing',
  name_hi = 'मुहूर्त एवं शुभ समय', slug_hi = 'मुहूर्त-एवं-शुभ-समय',
  icon = 'schedule', display_order = 4, is_active = true,
  description = 'Choosing shubh muhurat: Choghadiya, Abhijit, Rahu Kaal and the classical timing principles behind important beginnings.'
WHERE slug = 'muhurat-shastra';

-- 4. New categories (display_order 5-18)
INSERT INTO blog_categories (slug, name, name_hi, slug_hi, icon, description, display_order, is_active) VALUES
  ('planetary-transits', 'Planetary Transits', 'ग्रह गोचर', 'ग्रह-गोचर', 'orbit',
   'Gochar analysis: how planetary transits through rashis and bhavas shape collective and personal periods of change.', 5, true),
  ('dasha-planetary-periods', 'Dasha & Planetary Periods', 'दशा एवं ग्रहों का प्रभाव', 'दशा-एवं-ग्रहों-का-प्रभाव', 'timelapse',
   'Vimshottari and other dasha systems — the planetary timelines that activate natal promises and mark life''s milestones.', 6, true),
  ('nakshatra-astrology', 'Nakshatra Astrology', 'नक्षत्र ज्योतिष', 'नक्षत्र-ज्योतिष', 'star',
   'The 27 lunar mansions: deities, padas, planetary rulerships and the subtle personality cues the Moon''s position reveals.', 7, true),
  ('zodiac-signs-rashis', 'Zodiac Signs & Rashis', 'राशि एवं राशिचक्र', 'राशि-एवं-राशिचक्र', 'brightness_4',
   'Mesha to Meena: elements, modalities, planetary lords and sidereal divisions of the twelve rashis in classical Jyotish.', 8, true),
  ('houses-bhava-analysis', 'Houses & Bhava Analysis', 'भाव एवं भाव विश्लेषण', 'भाव-एवं-भाव-विश्लेषण', 'home_work',
   'The twelve bhavas: significations, house lords, and how planetary placement builds the story of a chart.', 9, true),
  ('yogas-doshas', 'Yogas & Doshas', 'योग एवं दोष', 'योग-एवं-दोष', 'balance',
   'Rajayogas, Dhana yogas, doshas and combinations — how classical formations arise and what they genuinely indicate.', 10, true),
  ('marriage-kundli-matching', 'Marriage & Kundli Matching', 'विवाह एवं कुंडली मिलान', 'विवाह-एवं-कुंडली-मिलान', 'favorite',
   'Kundli milan and marriage astrology: Ashtakoota scoring, Nadi–Bhakoot checks, Manglik analysis and Navamsa confirmation.', 11, true),
  ('remedies-rituals', 'Remedies & Rituals', 'ज्योतिषीय उपाय एवं अनुष्ठान', 'ज्योतिषीय-उपाय-एवं-अनुष्ठान', 'spa',
   'Upaya and anushtan: mantras, vratas, daana and other traditional remedies — what they are and how they are practised.', 12, true),
  ('vastu-architecture', 'Vastu & Architecture', 'वास्तु शास्त्र एवं वास्तुकला', 'वास्तु-शास्त्र-एवं-वास्तुकला', 'domain',
   'Vastu Shastra for homes and workplaces: directions, the Brahmasthan, five elements and practical, grounded application.', 13, true),
  ('gemstones-astrology', 'Gemstones & Astrology', 'रत्न एवं ज्योतिष', 'रत्न-एवं-ज्योतिष', 'diamond',
   'Ratna selection in Jyotish: planetary gemstones, substitutes, weight and metal conventions, and wearing traditions.', 14, true),
  ('numerology', 'Numerology', 'अंक ज्योतिष', 'अंक-ज्योतिष', 'pin',
   'Ank Jyotish: birth numbers, destiny numbers, name numerology and the Vedic–Chaldean crossover explained simply.', 15, true),
  ('hindu-festivals-traditions', 'Hindu Festivals & Traditions', 'हिंदू पर्व एवं परंपराएँ', 'हिंदू-पर्व-एवं-परंपराएँ', 'celebration',
   'The lunar–solar calendar behind Hindu festivals — why Diwali, Navratri and others fall when they do, and their astrological logic.', 16, true),
  ('mythology-ancient-stories', 'Mythology & Ancient Stories', 'पौराणिक कथाएँ एवं प्राचीन प्रसंग', 'पौराणिक-कथाएँ-एवं-प्राचीन-प्रसंग', 'history_edu',
   'Puranic stories and planetary lore: the myths behind grahas, nakshatras and tithis that give Jyotish its cultural depth.', 17, true),
  ('ancient-texts-scriptures', 'Ancient Texts & Scriptures', 'प्राचीन ग्रंथ एवं शास्त्र', 'प्राचीन-ग्रंथ-एवं-शास्त्र', 'library_books',
   'Guided tours of the classical canon — Brihat Parashara Hora Shastra, Jaimini Sutras, Brihat Samhita and more.', 18, true)
ON CONFLICT (slug) DO NOTHING;
