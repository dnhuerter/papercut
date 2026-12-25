// A page break set by hand (⌘Enter). It belongs to the paragraph or heading that opens the new page,
// like "page break before" in Word, and is stored as CSS, so it survives copying and exporting.
import { type Editor, Extension } from "@tiptap/core";
import { selectedClip } from "../clip/around";

export const PageBreak = Extension.create({
  name: "pageBreak",
  priority: 900, // before the line break that ⌘Enter makes otherwise
  addGlobalAttributes() {
    const pageBreak = {
      default: false,
      keepOnSplit: false,
      parseHTML: (el: HTMLElement) => el.style.breakBefore === "page",
      renderHTML: (a: Record<string, unknown>) => (a.pageBreak ? { style: "page-break-before: always" } : {}),
    };
    return [{ types: ["paragraph", "heading"], attributes: { pageBreak } }];
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": ({ editor }) => insertPageBreak(editor),
      Enter: ({ editor }) => splitFirstParagraph(editor),
      Backspace: ({ editor }) => removePageBreak(editor),
    };
  },
});

/** What follows the cursor goes to a new page. */
export function insertPageBreak(editor: Editor) {
  if (editor.isActive("table")) return true; // pages end between rows, not inside of cells
  const clip = selectedClip(editor.state);
  if (clip !== null) editor.commands.setTextSelection(clip + 1); // a selected clip is never overwritten
  return split(editor, true);
}

/** Enter inside the paragraph that opens a page: the break stays with the first half. */
function splitFirstParagraph(editor: Editor) {
  const { $from } = editor.state.selection;
  const { attrs, content } = $from.parent;
  return !!attrs.pageBreak && $from.parentOffset < content.size && split(editor, false);
}

/** Splits the paragraph, the first half keeps its own page break. */
function split(editor: Editor, breakBetween: boolean) {
  const { $from } = editor.state.selection;
  const [first, { attrs, content }] = [$from.before(), $from.parent];
  return editor
    .chain()
    .focus()
    .first(({ commands }) => [() => content.size > 0 && commands.splitListItem("listItem"), () => commands.splitBlock()])
    .command(({ tr }) => {
      tr.setNodeAttribute(first, "pageBreak", attrs.pageBreak);
      tr.setNodeAttribute(tr.selection.$from.before(), "pageBreak", breakBetween);
      return true;
    })
    .scrollIntoView()
    .run();
}

/** Backspace at the top of the page takes the break away before it joins paragraphs. */
function removePageBreak(editor: Editor) {
  const { empty, $from } = editor.state.selection;
  if (!empty || $from.parentOffset > 0 || !$from.parent.attrs.pageBreak) return false;
  return editor.commands.command(({ tr }) => {
    tr.setNodeAttribute($from.before(), "pageBreak", false);
    return true;
  });
}
