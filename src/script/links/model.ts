// Which quotes of a script have a link to their recording. Pure functions: lines in, quotes out.
// The link stands in the line of the quote, or in a line of its own right above or below it.
import { type Role, readLabel } from "../roles/label";
import { spokenText } from "../roles/spoken";

export interface LinkedLine {
  text: string;
  links: { address: string; text: string }[]; // hyperlinks and written out addresses; `text`: the words of a hyperlink
  role: Role | null;
  hasClip: boolean;
}
export interface LinkedQuote {
  key: string; // the same link and words are the same quote
  link: string;
  lines: string[]; // ways to read it, the best one first
  at: number[]; // the lines that belong to it; the clip goes below the last one
}

const SHORTEST = 4; // words, as in server/quotes.py: shorter ones are said everywhere
const ADDRESS = /https?:\/\/[^\s<>"“”„«»]+/gi;

/** Addresses in a text. The full stop or bracket behind one is not part of it. */
export const addresses = (text: string) => (text.match(ADDRESS) ?? []).map(withoutEnd);

export const withoutAddresses = (text: string) => text.replace(ADDRESS, (found) => found.slice(withoutEnd(found).length));

function withoutEnd(address: string): string {
  const shorter = address.replace(/[.,;:!?'’*\]]+$/, "");
  const opened = shorter.split("(").length >= shorter.split(")").length;
  return shorter.endsWith(")") && !opened ? withoutEnd(shorter.slice(0, -1)) : shorter;
}

export function linkedQuotes(lines: LinkedLine[]): LinkedQuote[] {
  const taken = new Set<number>();
  return lines.flatMap((line, i) => {
    const link = line.links[0]?.address;
    const quote = link ? quoteFor(lines, i, taken) : null;
    if (quote === null) return [];
    taken.add(quote);
    const at = [Math.min(i, quote), Math.max(i, quote)];
    if (at.some((n) => lines[n].hasClip) || isClipAlone(lines[at[1] + 1])) return [];
    return [{ key: `${link} ${said(lines[quote].text)}`, link, lines: readings(lines[quote]), at }];
  });
}

/** The line with the words: this one, or for a link on its own the one above, or below its label. */
function quoteFor(lines: LinkedLine[], i: number, taken: Set<number>) {
  if (hasWords(lines[i])) return lines[i].role === "quote" ? i : null;
  const isFree = (n: number) => lines[n]?.role === "quote" && !lines[n].links.length && !taken.has(n) && hasWords(lines[n]);
  const words = withoutAddresses(lines[i].text);
  if (readLabel(words)?.alone) return isFree(i + 1) ? i + 1 : null;
  if (lines[i].role === "cue" && /\p{L}/u.test(words)) return null; // music or a sound
  return [i - 1, i + 1].find(isFree) ?? null;
}

export const isClipAlone = (line: LinkedLine | undefined) => !!line?.hasClip && !line.text.trim();
export const hasWords = ({ text }: LinkedLine) => (said(text).match(/[\p{L}\d]+/gu) ?? []).length >= SHORTEST;

/** What is said, without label, address and directions. The brackets of "(…)" are no direction, something is left out there. */
export const said = (text: string) => spokenText(withoutAddresses(text).replace(/[[(]\s*(\.{3}|…)\s*[\])]/g, "…"));

/** A short hyperlink like "YouTube" may be part of the quote or not. */
function readings({ text, links }: LinkedLine) {
  const without = links.reduce((rest, link) => (link.text ? rest.replace(link.text, " ") : rest), text);
  return [...new Set([said(text), said(without)])].filter(Boolean);
}
