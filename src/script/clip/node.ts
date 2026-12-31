// Audio pill node: points at the original recording + time range (+ internal cuts).
// The recording itself is never changed. The NodeView lives in view.ts.
import { mergeAttributes, Node } from "@tiptap/core";
import { ClipView } from "./view";

export const Clip = Node.create({
  name: "clip",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    const rendered = false; // everything is in data-clip, also when a clip is copied
    return {
      source: { default: "", rendered },
      name: { default: "", rendered },
      start: { default: 0, rendered },
      end: { default: 0, rendered },
      text: { default: "", rendered },
      speaker: { default: null, rendered },
      segments: { default: null, rendered },
      meta: { default: null, rendered },
    };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-clip]",
        getAttrs: (el) => {
          try {
            return JSON.parse((el as HTMLElement).dataset.clip || "");
          } catch {
            return false;
          }
        },
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-clip": JSON.stringify(node.attrs), class: "clip" }), node.attrs.text];
  },
  renderText({ node }) {
    return node.attrs.text;
  },
  addNodeView() {
    return ({ node, view, getPos, decorations }) => new ClipView(node, view, getPos, decorations);
  },
});
