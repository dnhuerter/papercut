// Puts clips below the lines they belong to, as one step to undo.
import { closeHistory } from "@tiptap/pm/history";
import type { QuoteClip } from "../../api";
import { uid } from "../../util";
import { editor } from "../session";
import type { ClipAttrs } from "./model";

export interface ClipBelow {
  line: number; // place of the line in the script
  clip: QuoteClip;
  check?: string | null; // why the user should listen to it
}

export function insertBelow(clips: ClipBelow[]) {
  const { clip: node, paragraph } = editor.schema.nodes;
  const tr = closeHistory(editor.state.tr);
  // from the end, so that the places above stay right
  for (const { line, clip, check } of [...clips].sort((a, b) => b.line - a.line))
    tr.insert(endOfLine(line), paragraph.create(null, node.create(attrsOf(clip, check))));
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}

export const endOfLine = (pos: number) => pos + editor.state.doc.nodeAt(pos)!.nodeSize;

/** Whether the cursor is in a line: it may not be finished. */
export function isWriting(line: number) {
  const cursor = editor.isFocused ? editor.state.selection.head : -1;
  return cursor > line && cursor < endOfLine(line);
}

function attrsOf({ path, name, parts, text, speaker }: QuoteClip, check?: string | null): ClipAttrs {
  const segments = parts.length > 1 ? parts : null;
  const meta = { id: uid(), ...(check ? { check } : {}) };
  return { source: path, name, start: parts[0].start, end: parts.at(-1)!.end, text, speaker, segments, meta };
}
