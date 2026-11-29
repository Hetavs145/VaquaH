// Wake phrases for the voice assistant, matched against what the browser's speech
// recognition heard. Recognisers rarely spell "VaquaH" right, so the brand pattern
// accepts the common mishearings (vaqua, va qua, vakwa, waqua, bakwa, veh kwa, aqua ...).
// Keep the list in step with the Voice & Air Click guide (pages/Guide.jsx).

const BRAND = String.raw`(?:(?:v|w|b|bh)\s?(?:a|e|ae|ai|ay|ey|eh)?\s?(?:q|k|c)\s?(?:u|w)?\s?a+h?|a\s?(?:q|k)\s?(?:u|w)\s?a+h?)`;
// "assistant" and the assistant's name, with common mishearings
const HELPER = String.raw`(?:assistants?|assistance|assistent|asistant|a system|vane|wayne|vain|vein|wane)`;
const NAME = `(?:${BRAND}|${HELPER})`;

const PATTERNS = [
  // the brand name on its own or inside a sentence ("VaquaH", "hey vakwa")
  new RegExp(String.raw`\b${BRAND}\b`),
  // greeting + name: "hey assistant", "ok vane", "hello VaquaH"
  new RegExp(String.raw`\b(?:hey|hay|hi|hello|ok|okay|o k)\s+(?:there\s+)?${NAME}\b`),
  // verb + name: "start assistant", "open the voice assistant", "wake up VaquaH"
  new RegExp(String.raw`\b(?:start|starts|started|open|launch|wake up|wakeup|activate|begin|turn on|switch on|call)\s+(?:the\s+|my\s+)?(?:voice\s+)?${NAME}\b`),
  // name + verb, including Hindi/Gujarati: "assistant start", "assistant chalu karo", "VaquaH shuru karo"
  new RegExp(String.raw`\b${NAME}\s+(?:start|open|on|wake up|chalu|chaalu|shuru|suru|sharu)\b`),
  // a short command said on its own: "wake up", "start listening"
  /^(?:please\s+)?(?:wake up|wakeup|start listening|listen)(?:\s+please)?$/,
  // "voice assistant" / "talk to the assistant"
  new RegExp(String.raw`\b(?:voice\s+${HELPER}|talk to (?:the\s+)?${NAME})\b`),
];

const normalize = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** True when any of the recogniser's alternatives sounds like a wake phrase. */
export const isWakePhrase = (...alternatives) =>
  alternatives.some((alt) => {
    const t = normalize(alt);
    return !!t && PATTERNS.some((re) => re.test(t));
  });

export const WAKE_EXAMPLES = ['VaquaH', 'Hey VaquaH', 'Hey Vane', 'Start assistant', 'Open voice assistant', 'Wake up', 'Assistant chalu karo'];
