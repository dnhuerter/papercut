// What the table read plays: the host lines that are certain, and every clip, in the order of the script.
// Pure functions: lines in, steps out. A guess is never spoken, or the AI voice might say a quote.
import type { ClipAttrs } from "../clip/model";
import type { Guess } from "../roles/guess";
import { spokenText } from "../roles/spoken";
import { byLanguage, type Language, languageOf } from "./language";

/** A paragraph: its text and clips in order; `pos` is their place in the script. */
export interface PlannedLine {
  pos: number;
  aiVoice?: string;
  guess: Guess | null;
  parts: (string | { pos: number; clip: ClipAttrs })[];
}
export type SpokenStep = { pos: number; line: number; aiVoice?: string; text: string; language: Language };
export type Step = SpokenStep | { pos: number; line: number; clip: ClipAttrs };
export interface Plan {
  steps: Step[];
  guesses: number[]; // places of the lines left out because nobody confirmed who speaks
  quotes: number[]; // and of quotes that have no clip yet
}

/** What most of the script is spoken in, for lines that do not tell, as "Okay." */
export const usualLanguage = (lines: PlannedLine[]): Language => languageOf(lines.map(hostText).join("\n")) ?? "de";

export function planRead(lines: PlannedLine[], say: string, usual = usualLanguage(lines)): Plan {
  const pronounce = pronunciation(say);
  return {
    steps: lines.flatMap((line) => stepsOf(line, pronounce, usual)),
    guesses: lines.filter(({ guess }) => guess && !guess.sure).map(({ pos }) => pos),
    quotes: lines.filter((line, i) => isQuote(line) && !line.parts.some(isClip) && !isClipAlone(lines[i + 1])).map(({ pos }) => pos),
  };
}

/** `say` tells the German voice how to read foreign names; the English one gets the words as they are. */
function stepsOf(line: PlannedLine, pronounce: (text: string) => string, usual: Language): Step[] {
  const { pos, parts, aiVoice } = line;
  return parts.flatMap((part): Step[] => {
    if (isClip(part)) return [{ ...part, line: pos }];
    const text = isSpoken(line) ? spokenText(part) : "";
    if (!hasWords(text)) return [];
    return byLanguage(text, usual).map(({ text, language }) => ({
      pos,
      line: pos,
      ...(aiVoice ? { aiVoice } : {}),
      text: language === "de" ? pronounce(text) : text,
      language,
    }));
  });
}

type Part = PlannedLine["parts"][number];
const isClip = (part: Part): part is Exclude<Part, string> => typeof part !== "string";
const isSpoken = ({ guess }: PlannedLine) => !!guess?.sure && guess.role === "host";
const hostText = (line: PlannedLine) => (isSpoken(line) ? line.parts.filter((part) => typeof part === "string").join(" ") : "");
const isQuote = ({ guess }: PlannedLine) => guess?.role === "quote" && guess.sure;
/** The clip of a quote may stand below its text, in a line that is no quote of its own. */
const isClipAlone = (line: PlannedLine | undefined) =>
  !!line && line.guess?.role !== "quote" && line.parts.some(isClip) && line.parts.every((part) => isClip(part) || !part.trim());
const hasWords = (text: string) => /[\p{L}\d]/u.test(text);

/** Replaces words by how they are said, from lines like "Signal and Noise = Signal änd Neus". */
export function pronunciation(say: string) {
  const known = new Map(
    say
      .split("\n")
      .map((line) => line.split("=").map((side) => side.trim()))
      .filter(([written, spoken]) => written && spoken)
      .map(([written, spoken]) => [written.toLowerCase(), spoken]),
  );
  if (!known.size) return (text: string) => text;
  const written = [...known.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const words = new RegExp(`(?<![\\p{L}\\d])(?:${written.join("|")})(?![\\p{L}\\d])`, "giu");
  return (text: string) => text.replace(words, (word) => known.get(word.toLowerCase()) ?? word);
}
