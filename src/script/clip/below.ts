// Puts clips below the lines they belong to, as one step to undo.
import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import type { QuoteClip } from "../../api";
import { uid } from "../../util";
import { editor } from "../session";
import type { ClipAttrs } from "./model";

const FINISHED = 10_000; // without a change, longer than a pause to think of the next word

export interface ClipBelow {
  line: number; // place of the line in the script
  clip: QuoteClip;
  check?: string | null; // why the user should listen to it
  link?: string; // the clip is all of the recording behind it
  passageOf?: string; // the clip is a passage from the recording behind it
  words?: { from: number; to: number } | null; // places of the written words that the clip replaces
  instead?: number | null; // place of the line above that goes when this clip comes, or the one right below
}

export function insertBelow(clips: ClipBelow[]) {
  const { clip: node, paragraph } = editor.schema.nodes;
  const tr = closeHistory(editor.state.tr);
  // from the end, so that the places above stay right
  for (const { line, instead, words, ...clip } of [...clips].sort((a, b) => b.line - a.line)) {
    tr.insert(endOfLine(line), paragraph.create(null, node.create(attrsOf(clip))));
    if (typeof instead === "number") tr.delete(tr.mapping.map(instead), tr.mapping.map(endOfLine(instead), -1));
    if (words) removeWords(tr, tr.mapping.map(words.from), tr.mapping.map(words.to, -1));
  }
  inserting = true;
  try {
    editor.view.dispatch(tr);
    editor.view.dispatch(closeHistory(editor.state.tr));
  } finally {
    inserting = false;
  }
}

/** With their line, if nothing else stands in it. */
function removeWords(tr: Transaction, from: number, to: number) {
  const line = tr.doc.resolve(from);
  const isAll =
    !line.parent.textBetween(0, line.parentOffset).trim() &&
    !line.parent.textBetween(line.parentOffset + to - from, line.parent.content.size, "", " ♪").trim();
  if (isAll) tr.delete(line.before(), line.after());
  else tr.delete(from, to);
}

export const endOfLine = (pos: number) => pos + editor.state.doc.nodeAt(pos)!.nodeSize;

let writing = 0;
let inserting = false; // a change by the app, not by the user

/** After every change. Calls back when nothing was written for a while: a line is finished then, even with the cursor in it. */
export function whenFinished(then: () => void) {
  if (inserting) return;
  clearTimeout(writing);
  writing = window.setTimeout(() => {
    writing = 0;
    then();
  }, FINISHED);
}

/** Whether a line is being written. The cursor alone does not say so: it also stays where the user clicked or pasted. */
export function isWriting(line: number) {
  const cursor = writing && editor.isFocused ? editor.state.selection.head : -1;
  return cursor > line && cursor < endOfLine(line);
}

function attrsOf({ clip: { path, name, parts, text, speaker }, check, link, passageOf }: Omit<ClipBelow, "line" | "instead" | "words">): ClipAttrs {
  const segments = parts.length > 1 ? parts : null;
  const meta = { id: uid(), ...(check ? { check } : {}), ...(link ? { link } : {}), ...(passageOf ? { passageOf } : {}) };
  return { source: path, name, start: parts[0].start, end: parts.at(-1)!.end, text, speaker, segments, meta };
}
