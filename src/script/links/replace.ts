// Which words of a line go when the clip with them comes. Pure functions: texts in, offsets out.
import { wordsOf } from "./model";

const SAME = 0.9; // of the words: below that, the text says something else than the recording, and stays

const GAP = "[^\\p{L}\\d]+";
const OPENING = /[\s„“”"«»‚‘'*…]*$/;
const CLOSING = /^[\s.!?…,;“”"«»’‘'*]*/;

/** From where to where a quote stands in its line, with its quotation marks. Null if the clip has other words, or it is not in one piece. */
export function quoteIn(text: string, readings: string[], spoken: string): { from: number; to: number } | null {
  const heard = wordsOf(spoken);
  // the reading that is closest first: a short hyperlink behind the quote is one word too many
  for (const words of readings.map(wordsOf).sort((a, b) => likeness(b, heard) - likeness(a, heard))) {
    const found = likeness(words, heard) >= SAME && new RegExp(`(?<![\\p{L}\\d])${words.join(GAP)}(?![\\p{L}\\d])`, "iu").exec(text);
    if (!found) continue;
    const before = text.slice(0, found.index).replace(OPENING, "");
    const to = found.index + found[0].length;
    return { from: before ? before.length + 1 : 0, to: to + CLOSING.exec(text.slice(to))![0].length };
  }
  return null;
}

/** How many of the words two texts share in the same order, from 0 to 1. Whisper may have misheard one of many. */
function likeness(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  let row = new Array<number>(b.length + 1).fill(0); // the longest common subsequence
  for (const word of a) {
    const next = [0];
    for (let i = 0; i < b.length; i++) next.push(word === b[i] ? row[i] + 1 : Math.max(row[i + 1], next[i]));
    row = next;
  }
  return row[b.length] / Math.max(a.length, b.length);
}
