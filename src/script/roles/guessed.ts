// The lines of a script with their speakers, recognised once per version of the script.
import type { Node as PMNode } from "@tiptap/pm/model";
import { foundIn } from "./found";
import type { Guess } from "./guess";
import { readLines, type ScriptLine } from "./lines";
import { recognise } from "./recognise";

export type GuessedLine = ScriptLine & { guess: Guess | null };

let read: { doc: PMNode; lines: GuessedLine[] } | null = null;

export function guessedLines(doc: PMNode) {
  if (read?.doc !== doc) {
    const lines = readLines(doc).map((line) => ({ ...line, found: foundIn(line.text) }));
    const guesses = recognise(lines);
    read = { doc, lines: lines.map((line, i) => ({ ...line, guess: guesses[i] })) };
  }
  return read.lines;
}

/** After something new was found in the recordings. */
export const forgetGuesses = () => (read = null);
