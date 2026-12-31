// Puts clips from the recordings into the script: one clip into the line, several as paragraphs of their own.
import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { ClipAttrs } from "./model";

/** At the cursor, as one step to undo. Writing goes on after the last one. */
export function insertClips(editor: Editor, clips: ClipAttrs[]) {
  if (clips.length === 1) {
    const content = [
      { type: "clip", attrs: clips[0] },
      { type: "text", text: " " },
    ];
    return void editor.chain().focus().insertContent(content).run();
  }
  const tr = closeHistory(editor.state.tr);
  const end = putParagraphs(tr, tr.selection.to, clips).end;
  tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
  editor.view.focus();
}

/** Takes the place of an empty line, and splits a line with text. Returns where the first clip and the last line end up. */
export function putParagraphs(tr: Transaction, at: number, clips: ClipAttrs[]) {
  const { paragraph, clip } = tr.doc.type.schema.nodes;
  const lines = clips.map((attrs) => paragraph.create(null, [clip.create(attrs), paragraph.schema.text(" ")]));
  const $at = tr.doc.resolve(at);
  let from = at;
  if (!$at.parent.content.size) {
    from = $at.before();
    tr.replaceWith(from, $at.after(), lines);
  } else {
    if (!$at.parentOffset) from = $at.before();
    else if ($at.parentOffset === $at.parent.content.size) from = $at.after();
    else {
      tr.split(at);
      from = at + 1; // between the two halves
    }
    tr.insert(from, lines);
  }
  return { first: from + 1, end: from + lines.reduce((size, line) => size + line.nodeSize, 0) - 1 };
}
