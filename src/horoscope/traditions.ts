import type { PlanetName } from "../engine/kundli";

type TextPair = { en: string; hi: string };

// Sanskrit witness: https://stotranidhi.com/hi/navagraha-beeja-mantras-in-sanskrit/
// The Devanagari oṃ is written ॐ. Meanings gloss the salutation.
// Colours, numbers and directions follow the existing Vyotish editorial mapping.
// The deity is the graha invoked by the mantra.

/** §5 — planetary attribute table (colours/number/direction/deity/mantra). */
export interface PlanetAttributes {
  colours: Array<{ en: string; hi: string; swatch: string }>;
  number: number;
  direction: { en: string; hi: string } | null;
  deity: { en: string; hi: string };
  mantra: { hi: string; en: string; name: TextPair; meaning: TextPair };
}

export const PLANET_ATTRIBUTES: Record<PlanetName, PlanetAttributes> = {
  // Stotra Nidhi, Sun bīja. Lucky attributes are Vyotish conventions.
  Sun: {
    colours: [
      { en: "Saffron", hi: "केसरिया", swatch: "#FF9933" },
      { en: "Gold", hi: "स्वर्ण", swatch: "#E3B505" },
    ],
    number: 1,
    direction: { en: "East", hi: "पूर्व" },
    deity: { en: "Surya", hi: "सूर्य" },
    mantra: {
      hi: "ॐ ह्रां ह्रीं ह्रौं सः सूर्याय नमः",
      en: "oṃ hrāṃ hrīṃ hrauṃ saḥ sūryāya namaḥ",
      name: { en: "Sūrya bīja mantra", hi: "सूर्य बीज मंत्र" },
      meaning: { en: "Salutations to Sūrya.", hi: "सूर्य को नमन।" },
    },
  },
  // Stotra Nidhi, Moon bīja. Lucky attributes are Vyotish conventions.
  Moon: {
    colours: [
      { en: "White", hi: "सफ़ेद", swatch: "#F4F4F0" },
      { en: "Silver", hi: "चाँदी", swatch: "#D8DDE3" },
    ],
    number: 2,
    direction: { en: "North-West", hi: "उत्तर-पश्चिम" },
    deity: { en: "Chandra", hi: "चन्द्र" },
    mantra: {
      hi: "ॐ श्रां श्रीं श्रौं सः चन्द्राय नमः",
      en: "oṃ śrāṃ śrīṃ śrauṃ saḥ candrāya namaḥ",
      name: { en: "Chandra bīja mantra", hi: "चन्द्र बीज मंत्र" },
      meaning: { en: "Salutations to Chandra.", hi: "चन्द्र को नमन।" },
    },
  },
  // Stotra Nidhi, Mars bīja. Lucky attributes are Vyotish conventions.
  Mars: {
    colours: [
      { en: "Red", hi: "लाल", swatch: "#C0392B" },
      { en: "Crimson", hi: "गहरा लाल", swatch: "#922B21" },
    ],
    number: 9,
    direction: { en: "South", hi: "दक्षिण" },
    deity: { en: "Bhauma (Mars)", hi: "भौम (मंगल)" },
    mantra: {
      hi: "ॐ क्रां क्रीं क्रौं सः भौमाय नमः",
      en: "oṃ krāṃ krīṃ krauṃ saḥ bhaumāya namaḥ",
      name: { en: "Bhauma (Mars) bīja mantra", hi: "भौम (मंगल) बीज मंत्र" },
      meaning: { en: "Salutations to Bhauma (Mars).", hi: "भौम (मंगल) को नमन।" },
    },
  },
  // Stotra Nidhi, Mercury bīja. Lucky attributes are Vyotish conventions.
  Mercury: {
    colours: [{ en: "Green", hi: "हरा", swatch: "#2E7D4F" }],
    number: 5,
    direction: { en: "North", hi: "उत्तर" },
    deity: { en: "Budha", hi: "बुध" },
    mantra: {
      hi: "ॐ ब्रां ब्रीं ब्रौं सः बुधाय नमः",
      en: "oṃ brāṃ brīṃ brauṃ saḥ budhāya namaḥ",
      name: { en: "Budha (Mercury) bīja mantra", hi: "बुध बीज मंत्र" },
      meaning: { en: "Salutations to Budha (Mercury).", hi: "बुध को नमन।" },
    },
  },
  // Stotra Nidhi, Jupiter bīja. Lucky attributes are Vyotish conventions.
  Jupiter: {
    colours: [
      { en: "Yellow", hi: "पीला", swatch: "#E3B505" },
      { en: "Gold", hi: "स्वर्ण", swatch: "#D4A017" },
    ],
    number: 3,
    direction: { en: "North-East", hi: "उत्तर-पूर्व" },
    deity: { en: "Brihaspati (Guru)", hi: "बृहस्पति (गुरु)" },
    mantra: {
      hi: "ॐ ग्रां ग्रीं ग्रौं सः गुरवे नमः",
      en: "oṃ grāṃ grīṃ grauṃ saḥ gurave namaḥ",
      name: { en: "Brihaspati bīja mantra", hi: "बृहस्पति बीज मंत्र" },
      meaning: { en: "Salutations to Brihaspati.", hi: "बृहस्पति को नमन।" },
    },
  },
  // Stotra Nidhi, Venus bīja. Lucky attributes are Vyotish conventions.
  Venus: {
    colours: [
      { en: "White", hi: "सफ़ेद", swatch: "#F5EFE0" },
      { en: "Cream", hi: "क्रीम", swatch: "#F0E6D2" },
    ],
    number: 6,
    direction: { en: "South-East", hi: "दक्षिण-पूर्व" },
    deity: { en: "Shukra", hi: "शुक्र" },
    mantra: {
      hi: "ॐ द्रां द्रीं द्रौं सः शुक्राय नमः",
      en: "oṃ drāṃ drīṃ drauṃ saḥ śukrāya namaḥ",
      name: { en: "Shukra (Venus) bīja mantra", hi: "शुक्र बीज मंत्र" },
      meaning: { en: "Salutations to Shukra (Venus).", hi: "शुक्र को नमन।" },
    },
  },
  // Stotra Nidhi, Saturn bīja. Lucky attributes are Vyotish conventions.
  Saturn: {
    colours: [
      { en: "Blue", hi: "नीला", swatch: "#34495E" },
      { en: "Black", hi: "काला", swatch: "#2C3A47" },
    ],
    number: 8,
    direction: { en: "West", hi: "पश्चिम" },
    deity: { en: "Shani", hi: "शनि" },
    mantra: {
      hi: "ॐ प्रां प्रीं प्रौं सः शनैश्चराय नमः",
      en: "oṃ prāṃ prīṃ prauṃ saḥ śanaiścarāya namaḥ",
      name: { en: "Shani bīja mantra", hi: "शनि बीज मंत्र" },
      meaning: { en: "Salutations to Shani.", hi: "शनि को नमन।" },
    },
  },
  // Stotra Nidhi, Rahu bīja. Lucky attributes are Vyotish conventions.
  Rahu: {
    colours: [{ en: "Smoky", hi: "धुँधला", swatch: "#7F8C8D" }],
    number: 4,
    direction: { en: "South-West", hi: "दक्षिण-पश्चिम" },
    deity: { en: "Rahu", hi: "राहु" },
    mantra: {
      hi: "ॐ भ्रां भ्रीं भ्रौं सः राहवे नमः",
      en: "oṃ bhrāṃ bhrīṃ bhrauṃ saḥ rāhave namaḥ",
      name: { en: "Rahu bīja mantra", hi: "राहु बीज मंत्र" },
      meaning: { en: "Salutations to Rahu.", hi: "राहु को नमन।" },
    },
  },
  // Stotra Nidhi, Ketu bīja. Lucky attributes are Vyotish conventions.
  Ketu: {
    colours: [
      { en: "Grey", hi: "स्लेटी", swatch: "#95A5A6" },
      { en: "Brown", hi: "भूरा", swatch: "#8D6E63" },
    ],
    number: 7,
    direction: null, // §5: Ketu is excluded from direction assignment
    deity: { en: "Ketu", hi: "केतु" },
    mantra: {
      hi: "ॐ स्रां स्रीं स्रौं सः केतवे नमः",
      en: "oṃ srāṃ srīṃ srauṃ saḥ ketave namaḥ",
      name: { en: "Ketu bīja mantra", hi: "केतु बीज मंत्र" },
      meaning: { en: "Salutations to Ketu.", hi: "केतु को नमन।" },
    },
  },
};
