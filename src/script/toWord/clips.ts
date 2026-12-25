// How a clip stands in a Word document: who speaks, the words, and where they come from. A clip is set apart as a
// block of its own, only a short one in the middle of a sentence stays in the line. Pure functions.
import type { Word } from "../../audio/recordings";
import { speakerLabel } from "../../speakers";
import { hms, withoutExtension } from "../../util";
import { bare, clipSpeaker, matchingWords, paragraphs } from "../clip/label";
import type { ClipAttrs } from "../clip/model";
import { readLabel } from "../roles/label";
import { type Node, plainText } from "./xml";

export interface ClipText {
  label: string; // "O-Ton Jonas Reed:"
  lines: string[]; // what is said, or nothing for music and sounds
  source: string; // "Interview.wav, 00:01:12 – 00:01:20"
}
/** Text of a paragraph that stays together, or a clip that is set apart from it. */
export type Piece = { text: Node[] } | { clip: Node; label?: string };

const LONGEST_INLINE = 200; // characters
const PARAGRAPH = 600;
const GERMAN = /\b(und|der|die|das|ist|nicht|ein|eine|wir|ich|mit)\b/gi;
const ENGLISH = /\b(the|and|is|not|of|to|a|we|with|that|in)\b/gi;

/** What people who work with a script call a clip in its language. The import knows both words. */
export const clipWord = (script: string) => ((script.match(GERMAN)?.length ?? 0) > (script.match(ENGLISH)?.length ?? 0) ? "O-Ton" : "Clip");

export function describeClip(clip: ClipAttrs, words: Word[], clipWord: string): ClipText {
  const source = `${clip.name}, ${hms(clip.start)} – ${hms(clip.end)}`;
  if (!isSpoken(clip)) return { label: `Audio: ${withoutExtension(clip.name)}`, lines: [], source };
  const speaker = clipSpeaker(clip, words);
  return { label: `${[clipWord, speaker && speakerLabel(speaker)].filter(Boolean).join(" ")}:`, lines: linesOf(clip, words), source };
}

/** Without a transcript the text of a clip is only its name. */
const isSpoken = ({ text, name }: ClipAttrs) => !text.startsWith("♪") && ![bare(name), bare(withoutExtension(name)), ""].includes(bare(text));

/** With the transcript: a line per speaker, and […] where something was cut out. */
function linesOf(clip: ClipAttrs, words: Word[]) {
  const shown = matchingWords(clip, words);
  if (!shown) return inParagraphs(clip.text);
  const speakers = new Set(shown.map((w) => w.speakerName ?? ""));
  let { part } = shown[0];
  let speaker = "";
  return paragraphs(shown).map((paragraph) => {
    const name = paragraph.words[0].speakerName ?? "";
    const start = speakers.size > 1 && name && name !== speaker ? `${name}: ` : "";
    speaker = name;
    const said = paragraph.words.map((word) => {
      const cut = word.part === part ? "" : "[…] ";
      part = word.part;
      return cut + word.word.trim();
    });
    return start + said.join(" ");
  });
}

/** Long text gets paragraphs, always after a sentence. */
function inParagraphs(text: string) {
  const lines = [""];
  for (const sentence of text.match(/[^.!?]+[.!?]+["”“»]?|[^.!?]+$/g) ?? [text]) {
    if (lines.at(-1)!.length >= PARAGRAPH) lines.push("");
    lines[lines.length - 1] += sentence;
  }
  return lines.map((line) => line.trim());
}

/** "…" as in the language of the script. */
export const quoted = (said: string, word: string) => (word === "O-Ton" ? `„${said}“` : `“${said}”`);

// ---------- where a clip stands ----------
/** Cuts a paragraph where a clip is set apart. */
export function pieces(content: Node[]): Piece[] {
  const found: Piece[] = [];
  let before: Node[] = [];
  const endText = () => {
    const text = trimmed(before);
    if (text.length) found.push({ text });
    before = [];
  };
  content.forEach((node, i) => {
    if (node.type !== "clip" || !isApart(node, before, content.slice(i + 1))) return before.push(node);
    const label = labelIn(before);
    if (label) before = [];
    endText();
    found.push({ clip: node, label });
  });
  endText();
  return found.length ? found : [{ text: [] }];
}

/** Not in the middle of a sentence: the text before it has ended, and the one after it starts anew. */
function isApart(clip: Node, before: Node[], after: Node[]) {
  if (clip.attrs!.text.length > LONGEST_INLINE) return true;
  const [left, right] = [sentenceText(before), sentenceText(after)];
  if (/^[\p{Ll},;)]/u.test(right)) return false;
  return !left || !right || /[.!?:…"“”»)\]]$/.test(left);
}

/** Pictures and other clips count as words. */
const sentenceText = (nodes: Node[]) =>
  nodes
    .map((n) => (n.type === "text" || n.type === "hardBreak" ? plainText([n]) : "X"))
    .join("")
    .trim();

/** "O-Ton Jonas:" right before the clip already is its label, so it doesn't need a second one. */
function labelIn(before: Node[]) {
  const text = plainText(before).trim();
  const isPlain = before.every((n) => n.type === "text" && !n.marks?.some((m) => m.type === "comment"));
  const label = isPlain && text.endsWith(":") ? readLabel(text) : null;
  return label?.alone && label.role === "quote" ? text : undefined;
}

/** Without the spaces and line breaks around the place where the clip was. */
function trimmed(nodes: Node[]) {
  const text = [...nodes];
  const isEmpty = (n: Node | undefined) =>
    !!n && !n.marks?.some((m) => m.type === "comment") && (n.type === "hardBreak" || (n.type === "text" && !n.text!.trim()));
  while (isEmpty(text[0])) text.shift();
  while (isEmpty(text.at(-1))) text.pop();
  return text;
}
