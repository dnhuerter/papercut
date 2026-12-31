// Turns the flat word list of a transcript into paragraphs. Pure functions.
import type { Word } from "../api";

export interface Paragraph {
  first: number; // index of the first word
  last: number; // index of the last word (inclusive)
  speaker: string | null;
}

/** Words from the first to the last, both included. */
export type Passage = Pick<Paragraph, "first" | "last">;

const PAUSE = 2.5; // seconds of silence that start a new paragraph
const LONG = 90; // words after which a paragraph ends with its sentence
const TOO_LONG = 160; // words after which it ends anywhere

/** Everything the panel derives from the words of a transcript. */
export function readTranscript(words: Word[]) {
  return { words, paragraphs: buildParagraphs(words), speakers: [...new Set(words.flatMap((w) => w[3] || []))] };
}

/** Speaker turns, split at long pauses and after about 90 words. */
function buildParagraphs(words: Word[]): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  let first = 0;
  for (let i = 1; i <= words.length; i++) {
    if (i < words.length && !startsParagraph(words, i, i - first)) continue;
    paragraphs.push({ first, last: i - 1, speaker: words[first][3] });
    first = i;
  }
  return paragraphs;
}

function startsParagraph(words: Word[], i: number, length: number) {
  const [before, , end, speaker] = words[i - 1];
  const sentenceEnds = /[.?!…]$/.test(before);
  return words[i][3] !== speaker || words[i][1] - end > PAUSE || (length >= LONG && sentenceEnds) || length >= TOO_LONG;
}

/** A passage, cut where the paragraphs end. */
export const passages = (paragraphs: Paragraph[], { first, last }: Passage): Passage[] =>
  paragraphs.filter((p) => p.last >= first && p.first <= last).map((p) => ({ first: Math.max(first, p.first), last: Math.min(last, p.last) }));
