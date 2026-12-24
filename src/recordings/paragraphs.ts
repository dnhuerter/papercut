// Turns the flat word list of a transcript into paragraphs and chapters. Pure functions.
import type { Word } from "../api";

export interface Paragraph {
  first: number; // index of the first word
  last: number; // index of the last word (inclusive)
  speaker: string | null;
}

export interface Chapter {
  time: number;
  title: string;
}

const PAUSE = 2.5; // seconds of silence that start a new paragraph
const LONG = 90; // words after which a paragraph ends with its sentence
const TOO_LONG = 160; // words after which it ends anywhere

/** Everything the panel derives from the words of a transcript. */
export function readTranscript(words: Word[]) {
  const paragraphs = buildParagraphs(words);
  return { words, paragraphs, chapters: buildChapters(words, paragraphs), speakers: [...new Set(words.flatMap((w) => w[3] || []))] };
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

/** A chapter starts at a pause or a new speaker after 4 minutes, at the latest after 8. */
function buildChapters(words: Word[], paragraphs: Paragraph[]): Chapter[] {
  const chapters: Chapter[] = [];
  for (const { first, speaker } of paragraphs) {
    const time = words[first][1];
    const previous = words[first - 1];
    const since = time - (chapters.at(-1)?.time ?? 0);
    const goodPlace = previous && (time - previous[2] > 2 || speaker !== previous[3]);
    if (!chapters.length || since > 480 || (since > 240 && goodPlace)) chapters.push({ time, title: firstWords(words, first) });
  }
  return chapters;
}

const firstWords = (words: Word[], from: number) =>
  words
    .slice(from, from + 9)
    .map((w) => w[0])
    .join(" ")
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());
