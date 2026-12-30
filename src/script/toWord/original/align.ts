// Which paragraph of the script was which one in the Word file. Pure functions.

export interface Line {
  key: string; // the same for lines without a change
  text: string;
}

const ALIKE = 0.35; // from here on two lines count as the old and the new version of each other

/** For every new line the number of the old one, or -1. The order stays: a line that was moved counts as new. */
export function align(old: Line[], now: Line[]): number[] {
  const found: number[] = Array(now.length).fill(-1);
  for (const [o, n] of path(old, now, (a, b) => (a.key === b.key ? 1 : 0))) found[n] = o;
  let [from, start] = [0, 0];
  for (let n = 0; n <= now.length; n++) {
    if (n < now.length && found[n] < 0) continue;
    const end = n < now.length ? found[n] : old.length;
    for (const [o, i] of changed(old.slice(from, end), now.slice(start, n))) found[start + i] = from + o;
    [from, start] = [end + 1, n + 1];
  }
  return found;
}

/** Between two lines that stayed: which ones are versions of each other. */
function changed(old: Line[], now: Line[]): [number, number][] {
  if (old.length === 1 && now.length === 1) return [[0, 0]];
  const words = new Map([...old, ...now].map((line) => [line, wordsOf(line.text)]));
  return path(old, now, (a, b) => {
    const score = likeness(words.get(a)!, words.get(b)!);
    return score < ALIKE ? 0 : score;
  });
}

/** The pairs, in order, with the highest score together. */
function path(old: Line[], now: Line[], score: (a: Line, b: Line) => number): [number, number][] {
  const width = now.length + 1;
  const best = new Float32Array((old.length + 1) * width);
  for (let o = old.length - 1; o >= 0; o--)
    for (let n = now.length - 1; n >= 0; n--) {
      const pair = score(old[o], now[n]);
      const skip = Math.max(best[(o + 1) * width + n], best[o * width + n + 1]);
      best[o * width + n] = pair ? Math.max(skip, pair + best[(o + 1) * width + n + 1]) : skip;
    }
  const pairs: [number, number][] = [];
  for (let [o, n] = [0, 0]; o < old.length && n < now.length; ) {
    const here = best[o * width + n];
    if (here === best[(o + 1) * width + n]) o++;
    else if (here === best[o * width + n + 1]) n++;
    else pairs.push([o++, n++]);
  }
  return pairs;
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** From 0 to 1: how many of the words are in both. */
function likeness(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const left = new Map<string, number>();
  for (const word of a) left.set(word, (left.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of b) {
    const count = left.get(word) ?? 0;
    if (count) shared++;
    left.set(word, count - 1);
  }
  return (2 * shared) / (a.length + b.length);
}
