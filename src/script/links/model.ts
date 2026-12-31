// Which quotes of a script have a link to their recording. Pure functions: lines in, quotes out.
// The link stands in the line of the quote, or in a line of its own right above or below it.
// "O-Ton (link)" without the words gets all of the recording. When the words are written, their passage takes its place.
import { type Role, readLabel } from "../roles/label";
import { spokenText } from "../roles/spoken";

export interface LinkedLine {
  text: string;
  links: { address: string; text: string }[]; // hyperlinks and written out addresses; `text`: the words of a hyperlink
  role: Role | null;
  hasClip: boolean;
  wholeOfLink?: string | null; // its clip is all of the recording behind this link
  passageOf?: string | null; // its clip is a passage from the recording behind this link
  clipText?: string; // the words of its clips
  blanks?: number; // empty lines above it
}
export interface LinkedQuote {
  key: string; // the same link and words are the same quote
  link: string;
  lines: string[]; // ways to read it, the best one first; none: all of the recording
  at: number[]; // the lines that belong to it; the clip goes below the last one
  quote: number | null; // the line with the words, which the clip replaces
  instead: number | null; // the line with all of the recording, which the passage replaces
}

const SHORTEST = 4; // words, as in server/quotes.py: shorter ones are said everywhere
const NOTE = /^\s*(o-?\s?ton|ot)\b(?!.*:)/i; // of a quote, without the colon of a label
const ADDRESS = /https?:\/\/[^\s<>"“”„«»]+/gi;

/** Addresses in a text. The full stop or bracket behind one is not part of it. */
export const addresses = (text: string) => (text.match(ADDRESS) ?? []).map(withoutEnd);

/** "O-Ton (address) Words" is a label, too, as if it had a colon. */
export function withoutAddresses(text: string) {
  const rest = text.replace(ADDRESS, (found) => found.slice(withoutEnd(found).length));
  const [, head, words] = /^([^:()[\]\n]{1,40}?)\s*(?:\(\s*\)|\[\s*\])\s*([^\s:].*)$/s.exec(rest) ?? [];
  return head && rest !== text && readLabel(`${head}:`)?.role ? `${head}: ${words}` : rest;
}

function withoutEnd(address: string): string {
  const shorter = address.replace(/[.,;:!?'’*\]]+$/, "");
  const opened = shorter.split("(").length >= shorter.split(")").length;
  return shorter.endsWith(")") && !opened ? withoutEnd(shorter.slice(0, -1)) : shorter;
}

export function linkedQuotes(lines: LinkedLine[]): LinkedQuote[] {
  const taken = new Set<number>();
  return lines.flatMap((line, i) => {
    const link = line.links[0]?.address;
    if (!link || lines[i + 1]?.passageOf === link) return []; // the clip took the place of the words
    const quote = quoteFor(lines, i, taken);
    if (quote !== null) taken.add(quote);
    return [...wholeRecording(lines, i, quote ?? i, link), ...(quote === null ? [] : passage(lines, i, quote, link))];
  });
}

export const wholeKey = (link: string) => `${link} `;

/** All of the recording, right below a label like "O-Ton (link)" or a note like "O-Ton Jonas about the night (link)". */
function wholeRecording(lines: LinkedLine[], i: number, quote: number, link: string): LinkedQuote[] {
  const words = withoutAddresses(lines[i].text);
  const label = readLabel(words);
  const isOpen = label ? label.role === "quote" && (label.alone || !hasWords(lines[i])) : NOTE.test(words);
  const hasClip = [i, quote].some((n) => lines[n].hasClip || hasClipBelow(lines[n], lines[n + 1]));
  if (!isOpen || hasClip) return [];
  return [{ key: wholeKey(link), link, lines: [], at: [i, i], quote: null, instead: null }];
}

function passage(lines: LinkedLine[], i: number, quote: number, link: string): LinkedQuote[] {
  const at = [Math.min(i, quote), Math.max(i, quote)];
  const whole = [at[0] + 1, at[1] + 1].find((n) => lines[n]?.wholeOfLink === link) ?? null;
  const isDone = at.some((n) => lines[n].hasClip) || (at[1] + 1 !== whole && hasClipBelow(lines[quote], lines[at[1] + 1]));
  return isDone ? [] : [{ key: `${link} ${said(lines[quote].text)}`, link, lines: readings(lines[quote]), at, quote, instead: whole }];
}

/** The line with the words: this one, or for a link on its own the one above, or below its label. */
function quoteFor(lines: LinkedLine[], i: number, taken: Set<number>) {
  const words = withoutAddresses(lines[i].text);
  if (hasWords(lines[i])) return lines[i].role === "quote" || NOTE.test(words) ? i : null;
  const isFree = (n: number) => lines[n]?.role === "quote" && !lines[n].links.length && !taken.has(n) && hasWords(lines[n]);
  const label = readLabel(words);
  const below = lines[i + 1]?.wholeOfLink === lines[i].links[0].address ? i + 2 : i + 1;
  if (label?.alone) return isFree(below) && isNear(lines[below]) ? below : null;
  if (label?.role === "quote" || NOTE.test(words)) return null;
  if (lines[i].role === "cue" && /\p{L}/u.test(words)) return null; // music or a sound
  return [i - 1, i + 1].find(isFree) ?? null;
}

/** A text further down does not belong to the label. */
const isNear = ({ blanks = 0 }: LinkedLine) => blanks <= 1;
/** Whether the clip of a line stands below it. After empty lines it has to have its words, or it belongs to something else. */
export function hasClipBelow(line: LinkedLine, below: LinkedLine | undefined) {
  if (!below?.hasClip || below.text.trim()) return false;
  if (!below.blanks) return true;
  const words = wordsOf(said(line.text));
  const spoken = new Set(wordsOf(below.clipText ?? ""));
  return words.length > 0 && words.filter((word) => spoken.has(word)).length > words.length / 2;
}

export const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
export const hasWords = ({ text }: LinkedLine) => wordsOf(said(text)).length >= SHORTEST;

/** What is said, without label, address and directions. The brackets of "(…)" are no direction, something is left out there. */
export const said = (text: string) =>
  spokenText(
    withoutAddresses(text)
      .replace(NOTE, "")
      .replace(/[[(]\s*(\.{3}|…)\s*[\])]/g, "…"),
  );

/** A short hyperlink like "YouTube" may be part of the quote or not. */
function readings({ text, links }: LinkedLine) {
  const without = links.reduce((rest, link) => (link.text ? rest.replace(link.text, " ") : rest), text);
  return [...new Set([said(text), said(without)])].filter(Boolean);
}
