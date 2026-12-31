// Decides for every line of a script whether the host says it, someone in a recording, or nobody.
// From the safest clue to the least safe one: a correction, a label, the recordings, a name,
// quotation marks and links, the look, the lines before, and last the style of the words.
// Pure functions: lines in, guesses out. `why` is shown to the user and tells which rule decided.

import { hms } from "../../util";
import { withoutAddresses } from "../links/model";
import { type Guess, type Line, maybe, type Read, type Speaker, STRONG, sure } from "./guess";
import { isCue, type Label, readLabel } from "./label";
import { fromLook, type Looks, lookRoles } from "./looks";
import { nameRoles, withoutFalseNames } from "./names";
import { styleScore } from "./style";

const CONTRADICTS = 3; // points of style that put another clue in doubt

export function recognise(lines: Line[]): (Guess | null)[] {
  const read = withoutFalseNames(lines.map(withoutLinks).map((line) => ({ ...line, label: readLabel(line.text) })));
  const names = nameRoles(read);
  const below = belowLabels(read);
  const marked = read.map((line, i) => fromMarks(line, names) ?? fromLabelAbove(below[i], names));
  const looks = lookRoles(read, marked);
  const known = knownRoles(read, marked);
  const before = lastLabels(read, marked);
  return read.map((line, i) => {
    if (marked[i]) return marked[i];
    const guess = fromLook(line, before[i], looks, known) ?? fromBefore(line, before[i], names, known) ?? fromStyle(line, looks, known);
    return doubt(line, guess);
  });
}

/** An address says nothing about who speaks, and its colon is not the one of a label. */
const withoutLinks = (line: Line): Line => ({ ...line, text: withoutAddresses(line.text) });

/** For every line the label that stands alone above it, as long as the lines look like the first one below the label. */
function belowLabels(lines: Read[]) {
  let label: Label | null = null;
  let look: string | null = null;
  return lines.map((line) => {
    if (line.wholeClip) return null; // it stands between a label and the words that are still to come
    if (line.label || line.title) {
      label = line.label?.alone ? line.label : null;
      look = null;
      return null;
    }
    look ??= line.look;
    if (look !== line.look) label = null;
    return label;
  });
}

/** For every line, the labelled line it may belong to. A heading ends that, and so does a line that shows its own speaker. */
function lastLabels(lines: Read[], marked: (Guess | null)[]) {
  let last: Read | null = null;
  return lines.map((line, i) => {
    const before = last;
    if (line.label) last = line.label.alone ? null : line;
    else if (line.title || (marked[i] && marked[i].role !== "cue" && last?.label?.role !== "host")) last = null;
    return before;
  });
}

/** The roles that the script itself marks. Many scripts only mark the quotes, then a line without a mark stays a guess. */
function knownRoles(lines: Read[], marked: (Guess | null)[]) {
  const roles = lines.map(({ label, manual, found }, i) => label?.role ?? (marked[i]?.sure && !manual && !found ? marked[i].role : null));
  return new Set(roles.filter((role): role is Speaker => role === "host" || role === "quote"));
}

// ---------- marks: the line itself says it ----------
function fromMarks(line: Read, names: Map<string, Guess>): Guess | null {
  const { label } = line;
  if (line.manual) return sure(line.manual, "Set by you");
  if (line.struck) return sure("cue", "Crossed out");
  if (label?.alone) return sure("cue", `“${label.text}” is about the lines below`);
  if (label?.role) return sure(label.role, `Labelled “${label.text}”`);
  if (line.title) return sure("cue", "A heading");
  if (isCue(line.text)) return sure("cue", "Music, sound or direction");
  return fromRecording(line, names) ?? names.get(label?.name ?? "") ?? fromQuotation(line);
}

function fromRecording({ found }: Line, names: Map<string, Guess>): Guess | null {
  if (!found) return null;
  const isHost = names.get(found.speaker?.toLowerCase() ?? "")?.role === "host";
  return sure(isHost ? "host" : "quote", `${found.speaker ?? "Someone"} says this in ${found.name} at ${hms(found.start)}`);
}

function fromQuotation({ text, linked }: Line): Guess | null {
  if (linked) return sure("quote", "Starts with a link to its source");
  if (/^["„“”»«][^"„“”»«]+["“”«»][.!?]?$/.test(text.trim())) return sure("quote", "In quotation marks");
  if (/^[[(]?\d+:\d\d(:\d\d)?\s*[-–]\s*\d+:\d\d/.test(text.trim())) return maybe("quote", "Starts with times");
  return null;
}

// ---------- the lines before ----------
const labelRole = ({ role, name }: Label, names: Map<string, Guess>) => (role ? sure(role, "") : names.get(name!)!);

const fromLabelAbove = (label: Label | null, names: Map<string, Guess>): Guess | null =>
  label && { ...labelRole(label, names), why: `Below “${label.text}”` };

function fromBefore(line: Read, before: Read | null, names: Map<string, Guess>, known: Set<Speaker>): Guess | null {
  if (!before) return null;
  const guess = labelRole(before.label!, names);
  if (known.size < 2) return maybe("host", "Nothing marks it as a quote");
  return { role: guess.role, sure: guess.sure && line.look === before.look, why: "Goes on from the line before" };
}

// ---------- the style ----------
function fromStyle({ text }: Read, looks: Looks, known: Set<Speaker>): Guess | null {
  const score = styleScore(text);
  if (score >= STRONG) return maybe("host", "Sounds like the host");
  if (score <= -STRONG) return maybe("quote", "Sounds like someone in a recording");
  return looks.size || known.size ? maybe("host", "Nothing marks it as a quote") : null;
}

/** When the words sound like the other role, a sure guess becomes unsure and an unsure one changes. */
function doubt({ text }: Read, guess: Guess | null): Guess | null {
  const score = styleScore(text);
  if (!guess || guess.role === "cue" || Math.abs(score) < CONTRADICTS || score > 0 === (guess.role === "host")) return guess;
  const role = score > 0 ? "host" : "quote";
  return guess.sure ? { ...guess, sure: false } : maybe(role, `Sounds like ${role === "host" ? "the host" : "someone in a recording"}`);
}
