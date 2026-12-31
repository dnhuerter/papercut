// The words of a clip: paragraphs with speaker and time, and a ⋮ where something was cut out.
import type { Word } from "../../audio/recordings";
import { speakerColor } from "../../speakers";
import { hms } from "../../util";
import { type ClipAttrs, partOf, parts } from "./model";

const PARAGRAPH_SECONDS = 60;
const PARAGRAPH_WORDS = 100;
const TIME_EVERY = 300; // seconds
const TEXT_PARAGRAPH = 360; // characters

interface ShownWord extends Word {
  index: number; // position in the words around the clip
  part: number;
}
interface Paragraph {
  heading: string;
  words: ShownWord[];
}

export function renderLabel(label: HTMLElement, clip: ClipAttrs, words: Word[], onCut: (cut: number) => void) {
  const shown = matchingWords(clip, words);
  label.replaceChildren(...(shown ? spokenWords(shown, onCut) : plainText(clip.text)));
}

/** The words of the clip in the transcript. Null when a corrected or imported text says something else, which is shown as it is. */
export function matchingWords(clip: ClipAttrs, words: Word[]): ShownWord[] | null {
  const kept = parts(clip);
  const shown = words.map((w, index) => ({ ...w, index, part: partOf(w, kept) })).filter((w) => w.part >= 0);
  return shown.length && bare(shown.map((w) => w.word).join("")) === bare(clip.text) ? shown : null;
}

/** The clip's own speaker, or the one speaker of all its words. */
export function clipSpeaker(clip: ClipAttrs, words: Word[]) {
  if (clip.speaker) return clip.speaker;
  const kept = parts(clip);
  const speakers = new Set(words.filter((w) => w.speaker && partOf(w, kept) >= 0).map((w) => w.speaker!));
  return speakers.size === 1 ? [...speakers][0] : null;
}

/** Only letters and digits, to compare texts regardless of spaces and punctuation. */
export const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function spokenWords(shown: ShownWord[], onCut: (cut: number) => void) {
  const nodes: Node[] = [];
  let part = shown[0].part;
  paragraphs(shown).forEach(({ heading, words }, i) => {
    words.forEach((word, k) => {
      if (word.part !== part) nodes.push(cutButton(part, onCut));
      if (i && !k) nodes.push(...paragraphBreak());
      if (heading && !k) nodes.push(headingLine(heading, word));
      nodes.push(wordSpan(word), spaceAfter(word));
      part = word.part;
    });
  });
  return nodes;
}

export function paragraphs(shown: ShownWord[]) {
  const found: Paragraph[] = [];
  let lastTime = Number.NEGATIVE_INFINITY;
  shown.forEach((word, i) => {
    const previous = shown[i - 1];
    const paragraph = found.at(-1);
    const newSpeaker = speakerName(word) !== (previous ? speakerName(previous) : null);
    if (paragraph && !newSpeaker && !isFull(paragraph, previous, word)) return paragraph.words.push(word);
    const showTime = word.start - lastTime >= TIME_EVERY;
    if (showTime) lastTime = word.start;
    const heading = showTime || newSpeaker ? [speakerName(word), showTime ? hms(word.start) : null].filter(Boolean).join(" · ") : "";
    found.push({ heading, words: [word] });
  });
  return found;
}

const speakerName = (word: Word) => word.speakerName ?? word.speaker ?? null;

/** Long paragraphs end with the next sentence. */
function isFull({ words }: Paragraph, previous: Word, next: Word) {
  const long = next.start - words[0].start >= PARAGRAPH_SECONDS || words.length >= PARAGRAPH_WORDS;
  return long && /[.!?]$/.test(previous.word.trim());
}

function plainText(text: string) {
  const nodes: Node[] = [];
  let length = 0;
  for (const sentence of text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text]) {
    if (length >= TEXT_PARAGRAPH) {
      nodes.push(...paragraphBreak());
      length = 0;
    }
    nodes.push(document.createTextNode(sentence));
    length += sentence.length;
  }
  return nodes;
}

const paragraphBreak = () => [document.createElement("br"), document.createElement("br")];

function headingLine(text: string, word: Word) {
  const heading = document.createElement("span");
  heading.className = "audioParagraphLabel";
  heading.dataset.label = text;
  heading.setAttribute("aria-label", text);
  markSpeaker(heading, word);
  return heading;
}

/** Has the colour of the words. With another one, every space splits the text for macOS: it asks for all of the selected
 *  text with every ⌘ or ⇧ and converts each piece on its own. With thousands of them the app froze. */
function spaceAfter(word: Word) {
  const space = document.createElement("span");
  space.className = "wordSpace";
  space.textContent = " ";
  markSpeaker(space, word);
  return space;
}

function wordSpan(word: ShownWord) {
  const span = document.createElement("span");
  span.className = "inlineWord";
  Object.assign(span.dataset, { word: word.index, start: word.start, end: word.end });
  span.textContent = word.word.trim();
  markSpeaker(span, word);
  return span;
}

function markSpeaker(element: HTMLElement, { speaker }: Word) {
  if (!speaker) return;
  element.dataset.speaker = speaker;
  element.style.setProperty("--spk", speakerColor(speaker));
}

function cutButton(cut: number, onCut: (cut: number) => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cutGap";
  button.textContent = " ⋮ ";
  button.setAttribute("aria-label", "Edit cut boundaries");
  button.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onCut(cut);
  });
  return button;
}
