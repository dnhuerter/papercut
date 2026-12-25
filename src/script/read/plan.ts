// What the table read plays: the host lines that are certain, and every clip, in the order of the script.
// Pure functions: lines in, steps out. A guess is never spoken, or the AI voice might say a quote.
import type { ClipAttrs } from "../clip/model";
import type { Guess } from "../roles/guess";
import { spokenText } from "../roles/spoken";

/** A paragraph: its text and clips in order; `pos` is their place in the script. */
export interface PlannedLine {
  pos: number;
  guess: Guess | null;
  parts: (string | { pos: number; clip: ClipAttrs })[];
}
export type Step = { pos: number; line: number; text: string } | { pos: number; line: number; clip: ClipAttrs };
export interface Plan {
  steps: Step[];
  guesses: number[]; // places of the lines left out because nobody confirmed who speaks
  quotes: number[]; // and of quotes that have no clip yet
}

export function planRead(lines: PlannedLine[], say: string): Plan {
  const pronounce = pronunciation(say);
  return {
    steps: lines.flatMap((line) => stepsOf(line, pronounce)),
    guesses: lines.filter(({ guess }) => guess && !guess.sure).map(({ pos }) => pos),
    quotes: lines.filter(({ guess, parts }) => guess?.role === "quote" && guess.sure && !parts.some(isClip)).map(({ pos }) => pos),
  };
}

function stepsOf({ pos, guess, parts }: PlannedLine, pronounce: (text: string) => string): Step[] {
  const isSpoken = guess?.sure && guess.role === "host";
  return parts.flatMap((part): Step[] => {
    if (isClip(part)) return [{ ...part, line: pos }];
    const text = isSpoken ? spokenText(part) : "";
    return hasWords(text) ? [{ pos, line: pos, text: pronounce(text) }] : [];
  });
}

type Part = PlannedLine["parts"][number];
const isClip = (part: Part): part is Exclude<Part, string> => typeof part !== "string";
const hasWords = (text: string) => /[\p{L}\d]/u.test(text);

/** Number of the first step in or after a line; the first of all when nothing follows. */
export const stepFrom = (steps: Step[], line: number) =>
  Math.max(
    0,
    steps.findIndex((step) => step.line >= line),
  );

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
