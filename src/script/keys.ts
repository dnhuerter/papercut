// Keys that a word processor has and a web page does not: Tab, and the way from the text up into the title.
import { type Editor, Extension } from "@tiptap/core";
import { $ } from "../util";

export const WordKeys = Extension.create({
  name: "wordKeys",
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => indent(editor),
      "Shift-Tab": ({ editor }) => outdent(editor),
      ArrowUp: ({ editor }) => upToTitle(editor),
    };
  },
});

/** In a list one level deeper, in a table to the next cell, in text a tab. With text selected, a tab in front of every paragraph in it. */
function indent(editor: Editor) {
  if (editor.isActive("listItem")) editor.commands.sinkListItem("listItem");
  else if (editor.isActive("table")) editor.commands.goToNextCell() || editor.chain().addRowAfter().goToNextCell().run();
  else if (editor.state.selection.empty) editor.commands.insertContent("\t");
  else changeParagraphs(editor, (tr, start) => tr.insertText("\t", start));
  return true; // Tab never leaves the text
}

function outdent(editor: Editor) {
  if (editor.isActive("listItem")) editor.commands.liftListItem("listItem");
  else if (editor.isActive("table")) editor.commands.goToPreviousCell();
  else
    changeParagraphs(editor, (tr, start) => tr.doc.textBetween(start, tr.doc.resolve(start).end()).startsWith("\t") && tr.delete(start, start + 1));
  return true;
}

/** Calls `change` with the start of every paragraph in the selection, the last one first so that the others stay in place. */
function changeParagraphs(editor: Editor, change: (tr: Editor["state"]["tr"], start: number) => void) {
  editor.commands.command(({ tr }) => {
    const starts: number[] = [];
    tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
      if (node.isTextblock) starts.unshift(pos + 1);
    });
    for (const start of starts) change(tr, start);
    return true;
  });
}

function upToTitle({ state, view }: Editor) {
  const { empty, $from } = state.selection;
  const isBelow = $from.index(0) > 0 || ($from.depth > 1 && $from.index(1) > 0); // the second entry of a list or row of a table
  if (!empty || isBelow || !view.endOfTextblock("up")) return false;
  const title = $("#docTitle");
  title.focus();
  window.getSelection()?.selectAllChildren(title);
  window.getSelection()?.collapseToEnd();
  return true;
}
