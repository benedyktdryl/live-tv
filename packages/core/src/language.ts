/**
 * Stream language detection.
 *
 * Sources rarely state a stream's language explicitly. livetv.sx puts a flag
 * next to each link whose `title` is the language name ("English"); DLHD only
 * gives channel names, which usually end in a country ("TVP Sport Poland",
 * "beIN SPORTS en Español"). Languages are stored as ISO 639-1 codes.
 */

export interface LanguageInfo {
  code: string;
  name: string;
  flag: string;
}

const LANGUAGE_LIST: LanguageInfo[] = [
  { code: "en", name: "English", flag: "🇬🇧" },
  { code: "pl", name: "Polish", flag: "🇵🇱" },
  { code: "es", name: "Spanish", flag: "🇪🇸" },
  { code: "pt", name: "Portuguese", flag: "🇵🇹" },
  { code: "de", name: "German", flag: "🇩🇪" },
  { code: "fr", name: "French", flag: "🇫🇷" },
  { code: "it", name: "Italian", flag: "🇮🇹" },
  { code: "nl", name: "Dutch", flag: "🇳🇱" },
  { code: "ru", name: "Russian", flag: "🇷🇺" },
  { code: "uk", name: "Ukrainian", flag: "🇺🇦" },
  { code: "ar", name: "Arabic", flag: "🇸🇦" },
  { code: "tr", name: "Turkish", flag: "🇹🇷" },
  { code: "el", name: "Greek", flag: "🇬🇷" },
  { code: "he", name: "Hebrew", flag: "🇮🇱" },
  { code: "cs", name: "Czech", flag: "🇨🇿" },
  { code: "sk", name: "Slovak", flag: "🇸🇰" },
  { code: "hr", name: "Croatian", flag: "🇭🇷" },
  { code: "sr", name: "Serbian", flag: "🇷🇸" },
  { code: "sl", name: "Slovenian", flag: "🇸🇮" },
  { code: "bg", name: "Bulgarian", flag: "🇧🇬" },
  { code: "ro", name: "Romanian", flag: "🇷🇴" },
  { code: "hu", name: "Hungarian", flag: "🇭🇺" },
  { code: "sv", name: "Swedish", flag: "🇸🇪" },
  { code: "no", name: "Norwegian", flag: "🇳🇴" },
  { code: "da", name: "Danish", flag: "🇩🇰" },
  { code: "fi", name: "Finnish", flag: "🇫🇮" },
  { code: "hi", name: "Hindi", flag: "🇮🇳" },
  { code: "zh", name: "Chinese", flag: "🇨🇳" },
  { code: "ja", name: "Japanese", flag: "🇯🇵" },
  { code: "ko", name: "Korean", flag: "🇰🇷" },
  { code: "vi", name: "Vietnamese", flag: "🇻🇳" },
  { code: "th", name: "Thai", flag: "🇹🇭" },
  { code: "id", name: "Indonesian", flag: "🇮🇩" },
  { code: "fa", name: "Persian", flag: "🇮🇷" },
];

const BY_CODE = new Map(LANGUAGE_LIST.map((l) => [l.code, l]));

/** Extra spellings that livetv and channel names use for a language. */
const NAME_ALIASES: Record<string, string> = {
  english: "en",
  polish: "pl",
  polski: "pl",
  spanish: "es",
  español: "es",
  espanol: "es",
  castellano: "es",
  portuguese: "pt",
  português: "pt",
  german: "de",
  deutsch: "de",
  french: "fr",
  français: "fr",
  italian: "it",
  dutch: "nl",
  russian: "ru",
  ukrainian: "uk",
  arabic: "ar",
  turkish: "tr",
  greek: "el",
  hebrew: "he",
  czech: "cs",
  slovak: "sk",
  croatian: "hr",
  serbian: "sr",
  slovenian: "sl",
  bulgarian: "bg",
  romanian: "ro",
  hungarian: "hu",
  swedish: "sv",
  norwegian: "no",
  danish: "da",
  finnish: "fi",
  hindi: "hi",
  chinese: "zh",
  japanese: "ja",
  korean: "ko",
  vietnamese: "vi",
  thai: "th",
  indonesian: "id",
  persian: "fa",
  farsi: "fa",
};

export function languageInfo(code: string | null | undefined): LanguageInfo | null {
  return code ? (BY_CODE.get(code) ?? null) : null;
}

/** "🇵🇱 PL" — compact label for a stream row; "" when unknown. */
export function languageLabel(code: string | null | undefined): string {
  if (!code) return "";
  const info = BY_CODE.get(code);
  return info ? `${info.flag} ${code.toUpperCase()}` : code.toUpperCase();
}

/** Language name ("English", "español") or ISO code ("pl") → ISO code. */
export function languageFromName(name: string | null | undefined): string | null {
  const key = name?.trim().toLowerCase();
  if (!key) return null;
  if (BY_CODE.has(key)) return key;
  return NAME_ALIASES[key] ?? null;
}

/** Country or region words in channel names (matched case-insensitively). */
const COUNTRY_WORDS: Record<string, string> = {
  usa: "en",
  uk: "en",
  ireland: "en",
  australia: "en",
  nz: "en",
  canada: "en",
  poland: "pl",
  croatia: "hr",
  serbia: "sr",
  slovenia: "sl",
  bulgaria: "bg",
  israel: "he",
  romania: "ro",
  hungary: "hu",
  russia: "ru",
  ukraine: "uk",
  czech: "cs",
  france: "fr",
  afrique: "fr",
  italy: "it",
  italia: "it",
  germany: "de",
  spain: "es",
  mexico: "es",
  argentina: "es",
  chile: "es",
  colombia: "es",
  portugal: "pt",
  brazil: "pt",
  brasil: "pt",
  turkey: "tr",
  türkiye: "tr",
  greece: "el",
  cyprus: "el",
  netherlands: "nl",
  denmark: "da",
  sweden: "sv",
  norway: "no",
  finland: "fi",
  kuwait: "ar",
  qatar: "ar",
  mena: "ar",
  arabia: "ar",
};

/** Two-letter country codes; matched only in upper case so "in"/"it" in prose don't trigger. */
const COUNTRY_CODES: Record<string, string> = {
  US: "en",
  UK: "en",
  NZ: "en",
  PL: "pl",
  CZ: "cs",
  SK: "sk",
  DE: "de",
  AT: "de",
  IT: "it",
  FR: "fr",
  ES: "es",
  PT: "pt",
  BR: "pt",
  NL: "nl",
  GR: "el",
  TR: "tr",
  RU: "ru",
  RO: "ro",
  HU: "hu",
  SE: "sv",
  DK: "da",
  NO: "no",
  FI: "fi",
};

/** Broadcaster brands with a single language, used when no country is given. */
const BRAND_PATTERNS: [RegExp, string][] = [
  [/\b(?:rds|tva)\b/i, "fr"],
  [/\b(?:polsat|tvp)\b/i, "pl"],
  [/\b(?:fox deportes|univision|tudn|movistar|laliga|deportes)\b/i, "es"],
  [/\bsportv\b/i, "pt"],
  [/\bziggo\b/i, "nl"],
  [/\bmagenta\b|\bprosieben\b/i, "de"],
  [/\brai\b/i, "it"],
  [/\bmatch tv\b|\bmatch igra\b/i, "ru"],
  [/\bsky sports\b/i, "en"],
  [
    /\b(?:tsn\d?|nbc\w*|cbs\w*|abc|espn\w*|fox\w*|tnt sports|bt sport|premier sports|willow|supersport\w*|astro|golf channel|tennis channel|nhl|nba|mlb|ufc|peacock)\b/i,
    "en",
  ],
];

/** Best-effort language of a TV channel from its name, or null when unsure. */
export function languageFromChannel(channel: string | null | undefined): string | null {
  if (!channel) return null;
  const words = channel.split(/[\s()/,]+/).filter(Boolean);

  // An explicit language word wins ("beIN Sports MENA English 1", "en Español").
  for (const w of words) {
    const lang = NAME_ALIASES[w.toLowerCase()];
    if (lang) return lang;
  }
  // Then a country, scanning from the end where DLHD puts it.
  for (const w of [...words].reverse()) {
    const lang = COUNTRY_WORDS[w.toLowerCase()] ?? COUNTRY_CODES[w];
    if (lang) return lang;
  }
  if (/[А-Яа-яЁё]/.test(channel)) return "ru";
  for (const [re, lang] of BRAND_PATTERNS) if (re.test(channel)) return lang;
  return null;
}

/** Parse a user list like "pl, en" or "Polish,English" into unique ISO codes. */
export function parseLanguageList(raw: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(raw) ? raw : (raw ?? "").split(/[\s,;]+/);
  const out: string[] = [];
  for (const p of parts) {
    const code = languageFromName(p);
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/** System locale language first, then English. */
export function systemLanguages(locale = systemLocale()): string[] {
  const primary = locale.split(/[-_.]/)[0]?.toLowerCase();
  return parseLanguageList([primary ?? "", "en"]);
}

function systemLocale(): string {
  const env = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG;
  if (env && env !== "C" && env !== "POSIX") return env;
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return "en";
  }
}
