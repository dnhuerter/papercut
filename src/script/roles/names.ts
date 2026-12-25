// Whether a name in the script is the host's: "Jonas:" does not say it.
import { type Guess, maybe, type Read, STRONG, sure } from "./guess";
import { styleScore } from "./style";

const LABELLED = 0.2; // part of the lines that begin with a label, in a script that uses them

/** "Richtung: Norden" in a script without labels is no name, "Jonas: Hello" in one with labels is. */
export function withoutFalseNames(lines: Read[]): Read[] {
  const names = lines.map((l) => l.label?.name);
  const isRepeated = (name: string) => names.indexOf(name) !== names.lastIndexOf(name);
  const isCertain = ({ label }: Read) => !!label && (!!label.role || isRepeated(label.name!));
  const labelled = lines.filter((l) => isCertain(l) && !l.label!.alone).length >= lines.length * LABELLED;
  return labelled ? lines : lines.map((l) => (isCertain(l) ? l : { ...l, label: null }));
}

export function nameRoles(lines: Read[]): Map<string, Guess> {
  const byName = linesByName(lines);
  const roles = new Map<string, Guess>();
  for (const [name, own] of byName) {
    const guess = fromLabels(own) ?? fromStyle(own);
    if (guess) roles.set(name, guess);
  }
  const hostIsKnown = lines.some((l) => l.label?.role === "host") || [...roles.values()].some((g) => g.role === "host" && g.sure);
  for (const [name, own] of byName) if (!roles.has(name)) roles.set(name, notTheHost(own, hostIsKnown));
  return roles;
}

function linesByName(lines: Read[]) {
  const byName = new Map<string, Read[]>();
  for (const line of lines) {
    const name = line.label?.name;
    if (name) byName.set(name, [...(byName.get(name) ?? []), line]);
  }
  return byName;
}

const notTheHost = (own: Read[], hostIsKnown: boolean): Guess =>
  hostIsKnown ? { role: "quote", sure: own.length > 1, why: "Not the host" } : maybe("quote", "Named, but not as the host");

function fromLabels(own: Read[]): Guess | null {
  const manual = own.find((l) => l.manual && l.manual !== "cue" && !l.label!.role);
  if (manual) return sure(manual.manual!, "Set by you for this name");
  if (own.some((l) => l.label!.off)) return sure("quote", "Without “Off”, so from a recording");
  const roles = new Set(own.map((l) => l.label!.role).filter(Boolean));
  if (roles.size === 1) return sure([...roles][0]!, `Labelled as ${roles.has("host") ? "host" : "quote"} elsewhere`);
  return own.some((l) => l.found) ? sure("quote", "Found in the recordings") : null;
}

function fromStyle(own: Read[]): Guess | null {
  const score = own.reduce((sum, l) => sum + styleScore(spoken(l)), 0);
  return score >= STRONG ? maybe("host", "This name sounds like the host") : null;
}

/** The line without its label. */
const spoken = ({ text, label }: Read) => (label ? text.replace(/^[^:]*:\s*/, "") : text);
