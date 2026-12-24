// What a clip is, and every change to its times and words. No page, no editor: easy to test.
import type { Word } from "../../audio/recordings";

export interface Part {
  start: number;
  end: number;
}
export interface ClipAttrs {
  source: string; // absolute path of the recording
  name: string;
  start: number;
  end: number;
  text: string;
  speaker: string | null;
  segments: Part[] | null; // the kept parts, when something was cut out inside
  meta?: { id?: string } | null;
}

/** A boundary that can be moved: an outer edge, or one side of the cut after part number `cut`. */
export interface Edge {
  side: "start" | "end";
  cut: number | null;
}

const SHORTEST = 0.02; // seconds a part keeps when its edge is moved
const TRANSITION = 0.85; // seconds heard on each side of a cut
const EDGE_PREVIEW = 1.5;

export const parts = (clip: ClipAttrs): Part[] => clip.segments || [{ start: clip.start, end: clip.end }];

/** Number of the part a word belongs to, or -1 when it is not in the clip. */
export const partOf = (word: Part, kept: Part[]) => kept.findIndex((p) => word.end > p.start && word.start < p.end);

export function isValid(clip: ClipAttrs) {
  const kept = parts(clip);
  return (
    !!clip.source &&
    kept.length > 0 &&
    clip.start >= 0 &&
    kept.every((p, i) => p.end > p.start && p.start >= (i ? kept[i - 1].end : clip.start) && p.end <= clip.end)
  );
}

/** The same clip with other parts. A sound without a transcript keeps its name as text. */
export function withParts(clip: ClipAttrs, kept: Part[], words: Word[]): ClipAttrs {
  const text = words
    .filter((w) => partOf(w, kept) >= 0)
    .map((w) => w.word.trim())
    .join(" ");
  return { ...clip, start: kept[0].start, end: kept.at(-1)!.end, segments: kept, text: words.length ? text : clip.text };
}

function edgePart(clip: ClipAttrs, { side, cut }: Edge) {
  if (cut === null) return side === "start" ? 0 : parts(clip).length - 1;
  return side === "end" ? cut : cut + 1;
}

export const hasCut = (clip: ClipAttrs, cut: number) => cut + 1 < parts(clip).length;

export const edgeTime = (clip: ClipAttrs, edge: Edge) => parts(clip)[edgePart(clip, edge)][edge.side];

/** Moves an edge as far as the neighbouring part, the recording and the clip's own length allow. */
export function moveEdge(clip: ClipAttrs, edge: Edge, time: number, duration: number, words: Word[]): ClipAttrs {
  const kept = parts(clip).map((p) => ({ ...p }));
  const index = edgePart(clip, edge);
  const part = kept[index];
  if (edge.side === "start") part.start = Math.max(kept[index - 1]?.end ?? 0, Math.min(time, part.end - SHORTEST));
  else part.end = Math.min(kept[index + 1]?.start ?? duration, Math.max(time, part.start + SHORTEST));
  return withParts(clip, kept, words);
}

/** Cuts words out. Null when nothing would be left. */
export function cutWords(clip: ClipAttrs, chosen: Word[], words: Word[]): ClipAttrs | null {
  const kept = chosen.reduce((rest, word) => rest.flatMap((p) => without(p, word)), parts(clip));
  return kept.length ? withParts(clip, kept, words) : null;
}

/** Takes a passage out as its own clip; `rest` is null when it was the whole clip. */
export function takeOut(clip: ClipAttrs, passage: Part, words: Word[]) {
  const taken = parts(clip)
    .map((p) => ({ start: Math.max(passage.start, p.start), end: Math.min(passage.end, p.end) }))
    .filter((p) => p.end > p.start);
  const kept = parts(clip).flatMap((p) => without(p, passage));
  return { taken: withParts(clip, taken, words), rest: kept.length ? withParts(clip, kept, words) : null };
}

function without(part: Part, hole: Part): Part[] {
  if (hole.end <= part.start || hole.start >= part.end) return [part];
  return [
    { start: part.start, end: hole.start },
    { start: hole.end, end: part.end },
  ].filter((p) => p.end - p.start > 0.001);
}

/** What to play to judge an edge: the first or last moments, or the transition across a cut. */
export function previewParts(clip: ClipAttrs, { side, cut }: Edge): Part[] {
  const kept = parts(clip);
  const opening = (p: Part, seconds: number) => ({ start: p.start, end: Math.min(p.end, p.start + seconds) });
  const ending = (p: Part, seconds: number) => ({ start: Math.max(p.start, p.end - seconds), end: p.end });
  if (cut !== null) return [ending(kept[cut], TRANSITION), opening(kept[cut + 1], TRANSITION)];
  return [side === "start" ? opening(kept[0], EDGE_PREVIEW) : ending(kept.at(-1)!, EDGE_PREVIEW)];
}
