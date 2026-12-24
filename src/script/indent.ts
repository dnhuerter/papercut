// Paragraphs that start further right, as they come from Word. Backspace at the start takes the indent away.
import { type Editor, Extension } from "@tiptap/core";

export const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    const indent = {
      default: 0, // points
      parseHTML: (el: HTMLElement) => (el.style.marginLeft.endsWith("pt") ? Number.parseFloat(el.style.marginLeft) : 0),
      renderHTML: (a: Record<string, unknown>) => (a.indent ? { style: `margin-left: ${a.indent}pt` } : {}),
    };
    return [{ types: ["paragraph", "heading"], attributes: { indent } }];
  },
  addKeyboardShortcuts() {
    return { Backspace: ({ editor }) => removeIndent(editor) };
  },
});

function removeIndent(editor: Editor) {
  const { empty, $from } = editor.state.selection;
  if (!empty || $from.parentOffset > 0 || !$from.parent.attrs.indent) return false;
  return editor.commands.command(({ tr }) => {
    tr.setNodeAttribute($from.before(), "indent", 0);
    return true;
  });
}
