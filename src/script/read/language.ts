// Which language a host line is spoken in, German or English, so that the matching AI voice reads it.
// Pure functions: common words decide. A sentence without any goes with the one before it.

export type Language = "de" | "en";

// Words that look the same in both languages are missing on purpose: in, was, so, war, die, hat, will, bin, am, an, her, um.
const GERMAN =
  /(?<!\p{L})(?:und|der|das|den|dem|des|ist|nicht|ein|eine|einen|einem|einer|wir|ich|ihr|er|sie|es|mit|von|für|auf|zu|zum|zur|im|auch|wie|aber|oder|wenn|dass|sich|noch|nur|hier|heute|sind|waren|haben|hatte|wird|wurde|bei|nach|aus|über|uhr|nein|kein|keine|danke|willkommen|guten|gute)(?!\p{L})/giu;
const ENGLISH =
  /(?<!\p{L})(?:the|and|of|to|is|are|were|you|your|we|our|he|she|they|it|it's|that|this|with|for|from|on|at|as|but|or|not|have|has|had|be|been|by|what|when|who|how|there|here|today|a|i|i'm|my|his|their|yes|thanks|thank|welcome|good|hello)(?!\p{L})/giu;
const UMLAUT = /[äöüß]/giu;
const SENTENCE = /.+?[.!?…]+["“”»«)]*(?=\s+\p{Lu}|\s*$)|.+$/gsu;

const count = (text: string, words: RegExp) => text.match(words)?.length ?? 0;

/** Null when the words do not tell, as in "Okay." or a name. */
export function languageOf(text: string): Language | null {
  const plain = text.replace(/’/g, "'");
  const lead = count(plain, GERMAN) + count(plain, UMLAUT) - count(plain, ENGLISH);
  return lead ? (lead > 0 ? "de" : "en") : null;
}

/** The text in pieces of one language each, as long as possible, because a voice keeps its melody within a piece. */
export function byLanguage(text: string, usual: Language = "de"): { text: string; language: Language }[] {
  const sentences = (text.match(SENTENCE) ?? []).map((s) => s.trim()).filter(Boolean);
  const known = sentences.map(languageOf);
  let now = known.find(Boolean) ?? usual;
  const pieces: { text: string; language: Language }[] = [];
  sentences.forEach((sentence, i) => {
    now = known[i] ?? now;
    const last = pieces.at(-1);
    if (last?.language === now) last.text += ` ${sentence}`;
    else pieces.push({ text: sentence, language: now });
  });
  return pieces;
}
