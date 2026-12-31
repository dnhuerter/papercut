// Writing around clips. A clip is never replaced or deleted by accident:
// - Text typed or pasted while a clip is selected goes after it, Enter starts a new paragraph after it.
// - Backspace or Delete next to a clip selects it first; the next press deletes it.
// - A selection that runs across clips marks them as a whole, also when it starts inside one.
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { type EditorState, NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { ClipView } from "./view";

export const WritingAroundClips = Extension.create({
  name: "writingAroundClips",
  priority: 1000, // before the editor's own keys
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleKeyDown, handlePaste, decorations } })];
  },
});

/** Position of the clip that is selected as a whole, or null. */
export function selectedClip({ selection }: EditorState) {
  return selection instanceof NodeSelection && selection.node.type.name === "clip" ? selection.from : null;
}

/** Selects a clip as a whole. The window stays where it is: a long clip would jump to its start or end. */
export function selectClip(editor: EditorView, pos: number) {
  editor.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
  editor.focus();
}

/** As one step to undo. */
export function deleteClip(editor: EditorView, pos: number) {
  const tr = editor.state.tr.delete(pos, pos + 1);
  editor.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, pos))));
  editor.dispatch(closeHistory(editor.state.tr));
  editor.focus();
}

/** Puts the text cursor at a position next to a clip. */
export function writeAt(editor: EditorView, pos: number) {
  editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)).scrollIntoView());
  editor.focus();
}

/** Keys that put something into the text: characters, also through ´ and similar dead keys, tabs and line breaks. */
export const isWriting = (e: KeyboardEvent) =>
  !e.ctrlKey && !e.metaKey && (e.key.length === 1 || ["Enter", "Dead", "Process"].includes(e.key) || (e.key === "Tab" && !e.shiftKey));

const isDeleting = (e: KeyboardEvent) => e.key === "Backspace" || e.key === "Delete";

function handleKeyDown(editor: EditorView, e: KeyboardEvent) {
  const clip = selectedClip(editor.state);
  if (clip === null) return isDeleting(e) && selectClipBeside(editor, e.key === "Backspace");
  if (isDeleting(e)) return e.repeat; // holding the key down stops at a clip
  if (isWriting(e)) writeAt(editor, clip + 1);
  return false; // the editor goes on from the new cursor position
}

function handlePaste(editor: EditorView) {
  const clip = selectedClip(editor.state);
  if (clip !== null) writeAt(editor, clip + 1);
  return false;
}

function selectClipBeside({ state, dispatch }: EditorView, before: boolean) {
  const { empty, $from } = state.selection;
  const beside = before ? $from.nodeBefore : $from.nodeAfter;
  if (!empty || beside?.type.name !== "clip") return false;
  dispatch(state.tr.setSelection(NodeSelection.create(state.doc, before ? $from.pos - 1 : $from.pos)));
  return true;
}

function decorations({ doc, selection }: EditorState) {
  if (selection.empty || selection instanceof NodeSelection) return null;
  const marked: Decoration[] = [];
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (node.type.name === "clip") marked.push(Decoration.node(pos, pos + 1, { class: "inSelection" }));
  });
  return DecorationSet.create(doc, marked);
}

/** Selecting with the mouse from inside a clip into the text takes the whole clip along. */
export function selectBeyondClip({ dom, pos, editor }: ClipView) {
  const onRelease = ({ clientX, clientY, target }: PointerEvent) => {
    const head = dom.contains(target as Node) ? undefined : editor.posAtCoords({ left: clientX, top: clientY })?.pos;
    if (head === undefined || head === pos || head === pos + 1) return; // still only words of this clip
    const { doc, tr } = editor.state;
    editor.dispatch(tr.setSelection(TextSelection.between(doc.resolve(head > pos ? pos : pos + 1), doc.resolve(head))));
    editor.focus();
  };
  document.addEventListener("pointerup", onRelease, { once: true });
}
