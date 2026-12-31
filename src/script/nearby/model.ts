// Which quotes of a script are looked for in the open folder. Pure functions: lines in, quotes out.
import { hasClipBelow, hasWords, type LinkedLine, linkedQuotes, said } from "../links/model";
import { readLabel } from "../roles/label";

export interface NearbyLine extends LinkedLine {
  sure: boolean; // whether the role is certain
}
export interface OpenQuote {
  text: string; // what is said; the same words are the same quote
  speaker: string | null; // the name in the script, in small letters
  at: number; // its line
}

export function openQuotes(lines: NearbyLine[]): OpenQuote[] {
  const linked = new Set(linkedQuotes(lines).flatMap(({ at }) => at)); // their clip comes from the link
  const names = speakerNames(lines);
  return lines.flatMap((line, at) => {
    const isOpen = line.role === "quote" && line.sure && hasWords(line) && !line.hasClip && !hasClipBelow(line, lines[at + 1]);
    return isOpen && !linked.has(at) ? [{ text: said(line.text), speaker: names[at], at }] : [];
  });
}

/** A name counts for its own line and for the quotes right below it. */
function speakerNames(lines: NearbyLine[]) {
  let name: string | null = null;
  return lines.map(({ text, role }) => {
    const label = readLabel(text);
    if (label) name = label.name;
    else if (role !== "quote") name = null;
    return name;
  });
}

/** The one message for all of them. `untranscribed`: recordings that may have the missing ones. */
export function report(inserted: number, toCheck: number, untranscribed: number) {
  const quotes = inserted === 1 ? "a quote" : `${inserted} quotes`;
  return [
    inserted && `Inserted ${quotes} from your recordings`,
    toCheck && `${toCheck} to check`,
    untranscribed && `${recordings(untranscribed)} without a transcript`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const recordings = (n: number) => (n === 1 ? "1 recording" : `${n} recordings`);
