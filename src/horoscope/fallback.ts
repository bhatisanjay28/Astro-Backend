/** Bilingual editorial fallbacks for gaps in the Supabase phrase library. */
import type { Lang } from "./compose";
import type { Rating } from "./rules";

type Pair = readonly [en: string, hi: string];

const OUTLOOK: Record<Rating, Pair[]> = {
  excellent: [
    [
      "Choose one priority and give it your full attention.",
      "एक प्राथमिकता चुनें और उस पर पूरा ध्यान दें।",
    ],
    [
      "Use the momentum to take one manageable step.",
      "इस गति का उपयोग एक छोटा, संभव कदम उठाने के लिए करें।",
    ],
  ],
  good: [
    ["Build on work you have already started.", "जो काम शुरू कर चुके हैं, उसे आगे बढ़ाएँ।"],
    [
      "Give a little more time to what is working well.",
      "जो काम अच्छी तरह चल रहा है, उसे थोड़ा और समय दें।",
    ],
  ],
  moderate: [
    ["Keep plans simple and leave room to adjust.", "योजनाएँ सरल रखें और बदलाव की गुंजाइश छोड़ें।"],
    ["Notice what needs steady attention.", "देखें कि किस काम पर लगातार ध्यान देने की ज़रूरत है।"],
  ],
  challenging: [
    ["Give yourself time to review the details.", "बारीकियों पर दोबारा ध्यान देने के लिए समय निकालें।"],
    ["Break a demanding task into smaller steps.", "मुश्किल काम को छोटे कदमों में बाँटें।"],
  ],
};

const AREA: Record<string, Pair> = {
  health: ["Make room for everyday wellbeing.", "अपनी रोज़मर्रा की देखभाल के लिए समय रखें।"],
  career: [
    "Check which work priorities need attention.",
    "देखें कि काम की किन प्राथमिकताओं पर ध्यान देना है।",
  ],
  money: ["Review the expenses you have already planned.", "पहले से तय खर्चों की समीक्षा करें।"],
  wealth: ["Review the expenses you have already planned.", "पहले से तय खर्चों की समीक्षा करें।"],
  love: ["Make time to listen to someone close to you.", "किसी करीबी की बात सुनने के लिए समय निकालें।"],
  education: ["Pick a topic to revise.", "दोहराने के लिए एक विषय चुनें।"],
  family: ["Check in with someone at home.", "घर में किसी से हालचाल पूछें।"],
  business: ["Review what is already in progress.", "जो काम चल रहा है, उसकी समीक्षा करें।"],
  marriage: [
    "Ask your partner which plans matter to them.",
    "अपने साथी से पूछें कि कौन-सी योजनाएँ उनके लिए मायने रखती हैं।",
  ],
  children: [
    "Give younger family members room to share their plans.",
    "परिवार के छोटे सदस्यों को अपनी योजनाएँ बताने का मौका दें।",
  ],
};

const ACTIONS: Record<string, Pair[]> = {
  thought: [
    ["Small steps make room for reflection.", "छोटे कदम सोचने की गुंजाइश देते हैं।"],
    ["Patience gives a plan room to change.", "धैर्य से योजना में बदलाव की गुंजाइश रहती है।"],
  ],
  dos: [
    ["Give one practical task your undivided attention.", "एक व्यावहारिक काम पर पूरा ध्यान दें।"],
    [
      "Make one part of your plan easier to complete.",
      "अपनी योजना के एक हिस्से को पूरा करना आसान बनाएँ।",
    ],
  ],
  donts: [
    ["Avoid responding before you have heard the full question.", "पूरी बात सुने बिना जवाब देने से बचें।"],
    [
      "Avoid adding tasks before you check the time you have.",
      "अपने पास कितना समय है, यह देखे बिना नए काम जोड़ने से बचें।",
    ],
  ],
  "clause.pos": [
    ["{planet} in your {house} adds support", "{house} में {planet} का गोचर सहायक है"],
    [
      "{planet} brings a supportive influence to your {house}",
      "{planet} का गोचर आपके {house} में सहायक प्रभाव लाता है",
    ],
  ],
  "clause.neg": [
    ["{planet} in your {house} calls for patience", "{house} में {planet} का गोचर धैर्य का संकेत देता है"],
    [
      "{planet} brings some pressure to your {house}",
      "{planet} का गोचर आपके {house} में कुछ दबाव का संकेत देता है",
    ],
  ],
  "clause.closing": [
    ["keep plans manageable", "योजनाएँ अपनी क्षमता के अनुसार रखें"],
    ["leave time to review your plans", "अपनी योजनाओं की समीक्षा के लिए समय रखें"],
  ],
};

export function fallbackForSlot(
  slot: string,
  rating: Rating,
  lang: Lang = "en",
  condition = "",
): string[] {
  const language = lang === "hi" ? 1 : 0;
  const actions = ACTIONS[slot];
  if (actions) {
    const house = /^house=(\d+)\./.exec(condition)?.[1];
    const prefix = house ? (lang === "hi" ? `भाव ${house} · ` : `House ${house} · `) : "";
    return actions.map((pair) => prefix + pair[language]);
  }
  const area = AREA[slot.split(".")[1] ?? ""];
  return OUTLOOK[rating].map((pair) =>
    area ? `${area[language]} ${pair[language]}` : pair[language],
  );
}
