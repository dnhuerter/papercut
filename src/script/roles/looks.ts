// What the look of a line says: bold, colour or side, when only one of the two speakers has it.
import { type Guess, maybe, type Read, type Speaker, STRONG } from "./guess";
import { styleScore } from "./style";

export interface LookRole {
  role: Speaker;
  examples: number;
}

/** Null: both the host and the quotes look like this. */
export type Looks = Map<string, LookRole | null>;

/** The looks in the script, and the role when only one has it. */
export function lookRoles(lines: Read[], marked: (Guess | null)[]): Looks {
  const roles: Looks = new Map();
  lines.forEach(({ look }, i) => {
    const role = marked[i]?.role;
    if (!role || role === "cue") return;
    const seen = roles.get(look);
    if (seen === undefined) roles.set(look, { role, examples: 1 });
    else if (seen?.role === role) seen.examples++;
    else roles.set(look, null);
  });
  return roles.size ? roles : looksByStyle(lines);
}

/** Without any mark: two looks that sound different are the two roles. */
function looksByStyle(lines: Read[]): Looks {
  const scores = new Map<string, number>();
  for (const { look, text } of lines) scores.set(look, (scores.get(look) ?? 0) + styleScore(text));
  const strong = [...scores].filter(([, score]) => Math.abs(score) >= STRONG);
  const roles = new Map(strong.map(([look, score]) => [look, { role: score > 0 ? "host" : "quote", examples: 1 }] as [string, LookRole]));
  return new Set([...roles.values()].map((r) => r.role)).size === 2 ? roles : new Map();
}

export function fromLook({ look }: Read, before: Read | null, looks: Looks, known: Set<Speaker>): Guess | null {
  if (before && (before.label?.alone || (before.look === look && !look))) return null; // normal text goes on as before
  if (!look && known.size < 2) return null; // only the quotes are marked: normal text says nothing
  const same = looks.get(look);
  if (same) return { role: same.role, sure: same.examples > 1, why: `Looks like the other ${same.role} lines` };
  if (same === null || !looks.size) return null;
  if (look) return maybe("quote", "Set apart from the other lines");
  return [...looks.values()].every((l) => l?.role === "quote") ? maybe("host", "Not set apart like the quotes") : null;
}
