// Reads who speaks from the beginning of a line: "MOD:", "HOST (MAYA):", "O-Ton Jonas [Studio]:", "Maya Off:".

export type Role = "host" | "quote" | "cue"; // cue: music, sounds, directions, headings; nobody says it

export interface Label {
  text: string; // as in the script
  role: "host" | "quote" | null; // null: only a name
  name: string | null; // in small letters
  off: boolean; // "Maya Off" is the host line of someone who is also heard in recordings
  alone: boolean; // the line has nothing else, the text comes below
}

const HOST =
  /^(mod|mode?s|(an|ab|zwischen)?mod(eration)?|moderator(in)?|hosts?|sprecher(in)?|presenter|narrat(or|ion)|erzähler(in)?|autor(in)?|reporter(in)?|off(text|sprecher(in)?)?|voiceover|vo|text|frage)$/;
const QUOTE =
  /^(oton|ot|clip|einspieler|zuspieler|zuspielung|soundbite|sot|actuality|voxpop|umfrage|sprachi|sprachnachricht|memo|gast|guest|interview(partner(in)?)?|zitat|antwort)$/;
const CUE =
  /^(sfx|fx|musik|music|atmo|sound|soundeffekt|geräusche?|foley|jingle|regie|hinweis|notiz|note|anmerkung|achtung|schnitt|theme|trenner|todo|titel|title|folge|episode|datum|dauer|länge)$/;
const CUE_ALONE = /^([\p{L}-]+ ){0,2}(jingle|musik|music|atmo|sfx|trenner|theme|ad break|werbung)( [\p{L}\d-]+){0,2}$/iu;
const CAPITALS = /^(MOD|HOST|OT|O-TON|OFF|VO)(?= )/; // these need no colon

const NAME_WORD = /^(\p{Lu}[\p{L}.'’-]*|von|van|de|der|den|zu)$/u;
const NUMBER = /^[\d.:–#-]+$/;
/** Capitalised words in front of a colon that are nobody's name. */
const NO_NAMES = new Set(
  "richtung einstieg einstiege mögliche möglicher szene akt teil am im zum der die das den dem ein eine mein meine sein seine ihr ihre unser und aber oder also denn kurz fazit ergebnis beispiel fakt tipp problem quelle quellen thema wichtig ps the a an my his her our and but or so fact result example source topic nur doch dann heute hier jetzt da was wer wie wo warum what who how why where".split(
    " ",
  ),
);

export function readLabel(line: string): Label | null {
  const text = plain(line);
  const [, inside, after] = /^\[([^\]]+)\]\s*:?\s*(.*)$/s.exec(text) ?? /^\(([^)]+)\)\s*:?\s*(.*)$/s.exec(text) ?? [];
  if (inside) return inBrackets(inside, after);
  return withColon(text) ?? withoutColon(text);
}

/** Without a bullet, and with a colon only where one ends a label: not in "12:30", "Moderator:in" or a link. */
const plain = (line: string) =>
  line
    .trim()
    .replace(/^[-–•]\s+/, "")
    .replace(/(\d):(?=\d)/g, "$1.")
    .replace(/(\p{L})[:*_](in(?:nen)?)\b/gu, "$1$2")
    .replace(/^o ton\b/i, "O-Ton");

function inBrackets(inside: string, after: string): Label | null {
  const [head, ...rest] = inside.split(/:\s*/);
  const label = describe(head);
  return label?.role ? { ...label, alone: !after && !rest.join("") } : null;
}

function withColon(text: string): Label | null {
  const [, head, rest] = /^([^:\n]{1,60}):(?!\/\/)\s*(.*)$/s.exec(text) ?? [];
  const label = head ? describe(head) : null;
  return label && { ...label, alone: !rest };
}

function withoutColon(text: string): Label | null {
  const [, head, rest] = /^([^\t]{1,40}?)(?:\s*\t\s*|\s+[–—-]\s+)(.+)$/s.exec(text) ?? [];
  const beforeDash = head ? describe(head) : null;
  if (rest && beforeDash?.role) return { ...beforeDash, alone: false };
  const whole = text.length <= 60 && !/[.!?…]$/.test(text) ? describe(text) : null;
  if (whole?.role) return { ...whole, alone: true };
  const [capitals] = CAPITALS.exec(text) ?? [];
  return capitals ? { ...describe(capitals)!, alone: false } : null;
}

/** What a label says, or null when these words are none. */
function describe(head: string): Omit<Label, "alone"> | null {
  const brackets = [...head.matchAll(/[[(]([^\])]*)[\])]/g)].map((m) => m[1]);
  const words = head
    .replace(/[[(][^\])]*[\])]/g, " ")
    .split(/[\s/,_]+/)
    .filter(Boolean);
  if (!words.length || words.length > 6) return null;
  const at = [0, words.length - 1].find((i) => roleOf(words[i]));
  const rest = words.filter((w, i) => i !== at && !NUMBER.test(w));
  if (/^\p{Ll}/u.test(rest[0] ?? "") || !rest.every((w) => NAME_WORD.test(w)) || CUE.test(bare(words[0]))) return null;
  const role = (at === undefined ? null : roleOf(words[at])) ?? brackets.map(roleOf).find(Boolean) ?? null;
  const name = nameIn(rest) ?? (role && brackets.length ? nameIn(brackets[0].split(",")[0].split(/\s+/)) : null);
  if (!role && !name) return null;
  return { text: head.trim(), role, name, off: [...words, ...brackets].some((w) => bare(w) === "off") && !!name };
}

const bare = (word: string) =>
  word
    .toLowerCase()
    .replace(/[\d.#–-]+$/, "")
    .replaceAll("-", "");
const roleOf = (word: string) => (HOST.test(bare(word)) ? "host" : QUOTE.test(bare(word)) ? "quote" : null);

function nameIn(words: string[]) {
  const isName = words.length > 0 && words.every((w) => NAME_WORD.test(w)) && !NO_NAMES.has(words[0].toLowerCase());
  return isName && !roleOf(words[0]) ? words.join(" ").toLowerCase() : null;
}

/** Music, sounds and directions: "[SFX: rain]", "Musik: Titelthema", "(lacht)", "*seufzt*". */
export function isCue(line: string) {
  const text = line.trim();
  const [, head] = /^([\p{L}-]+)[^:]{0,20}:/u.exec(text) ?? [];
  if (head && CUE.test(head.toLowerCase())) return true;
  if (/^(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*)[.:]?$/.test(text)) return !readLabel(text);
  return CUE_ALONE.test(text);
}
