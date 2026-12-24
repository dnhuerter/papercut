// Audio pill node: points at the original recording + time range (+ internal cuts).
// The recording itself is never changed. The NodeView lives in pill.ts.
import { Node, mergeAttributes } from "@tiptap/core";
import { pillNodeView } from "./pill";

export interface ClipAttrs {
  source: string; // absolute path of the recording
  name: string;
  start: number;
  end: number;
  text: string;
  speaker: string | null;
  segments: { start: number; end: number }[] | null;
  meta?: { id?: string; wordStyles?: Record<string, Record<string, string>> } | null;
}

export const Clip = Node.create({
  name: "clip",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      source: { default: "" },
      name: { default: "" },
      start: { default: 0 },
      end: { default: 0 },
      text: { default: "" },
      speaker: { default: null },
      segments: { default: null },
      meta: { default: null },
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
    return ({ node, view, getPos }) => pillNodeView(node, view, getPos as () => number | undefined) as any;
  },
});
