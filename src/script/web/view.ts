// Shows written out addresses as links and opens a link with a click. The script itself does not change: a link always
// leads where its text says, and there is nothing to undo.
import { Extension } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Transform } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { type WrittenLink, writtenLinks } from "./model";

/** Links that are in the text itself: from a file, or an address pasted onto selected words. */
export const Hyperlink = Link.extend({ addPasteRules: () => [] }).configure({ openOnClick: false, autolink: false });

export const WebLinks = Extension.create({
  name: "webLinks",
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("webLinks");
    return [
      new Plugin({
        key,
        state: { init: (_, { doc }) => decorate(doc), apply: (tr, shown) => (tr.docChanged ? decorate(tr.doc) : shown) },
        props: { decorations: (state: EditorState) => key.getState(state), handleDOMEvents: { click: onClick } },
      }),
    ];
  },
});

const decorate = (doc: PMNode) =>
  DecorationSet.create(
    doc,
    linksIn(doc).map(({ from, to, href }) => Decoration.inline(from, to, { class: "webLink", "data-href": href })),
  );

/** The addresses with their places in the script. Those that are hyperlinks already are left out. */
function linksIn(doc: PMNode): WrittenLink[] {
  const links: WrittenLink[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const start = pos + 1;
    const text = node.textBetween(0, node.content.size, "", " "); // a clip or line break counts as one letter, as in the script
    for (const { from, to, href } of writtenLinks(text))
      if (!node.rangeHasMark(from, to, doc.type.schema.marks.link)) links.push({ from: start + from, to: start + to, href });
    return false;
  });
  return links;
}

/** The script with its addresses as hyperlinks, for the export. */
export function withHyperlinks(doc: PMNode): PMNode {
  const change = new Transform(doc);
  for (const { from, to, href } of linksIn(doc)) change.addMark(from, to, doc.type.schema.marks.link.create({ href }));
  return change.doc;
}

/** Alt and a click puts the cursor into a link, and selecting words does not open it either. */
function onClick(view: EditorView, e: MouseEvent) {
  const link = (e.target as HTMLElement).closest<HTMLElement>("[data-href], a[href]");
  if (!link) return false;
  e.preventDefault();
  if (e.altKey || e.detail > 1 || !view.state.selection.empty) return false;
  open(link.dataset.href ?? link.getAttribute("href")!);
  return true;
}

/** Through a link and not window.open: the Mac app passes only links on to the browser. */
function open(href: string) {
  if (!/^(https?|mailto):/i.test(href)) return;
  Object.assign(document.createElement("a"), { href, target: "_blank", rel: "noopener noreferrer" }).click();
}
