// Writes Word's XML as text. Everything that comes from the script goes through `text` or an attribute, which escape it.
import type { JSONContent } from "@tiptap/core";
import { esc } from "../../util";

export type Node = JSONContent;
export type Attributes = Record<string, string | number | undefined>;

const TWIPS_PER_PX = 15;
const TWIPS_PER_POINT = 20;
/** Characters that XML does not allow, not even escaped. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the ones to remove
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const text = (s: string) => esc(s.replace(FORBIDDEN, ""));

/** An element of Word's own vocabulary: `el("jc", { val: "center" })`. Attributes that are undefined are left out. */
export function el(name: string, attributes: Attributes = {}, ...content: string[]) {
  const written = Object.entries(attributes).flatMap(([key, value]) =>
    value === undefined ? [] : [` ${key.includes(":") ? key : `w:${key}`}="${text(String(value))}"`],
  );
  const start = `w:${name}${written.join("")}`;
  return content.length ? `<${start}>${content.join("")}</w:${name}>` : `<${start}/>`;
}

export const val = (name: string, value: string | number | undefined) => (value === undefined ? "" : el(name, { val: value }));
export const twips = (px: number) => Math.round(px * TWIPS_PER_PX);
export const twipsOfPoints = (points: number) => Math.round(points * TWIPS_PER_POINT);

/** Every node inside, the closest first, in the order of the script. */
export function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.content ?? []) yield* walk(child);
}

export const plainText = (nodes: Node[]) => nodes.map((n) => (n.type === "text" ? n.text : n.type === "hardBreak" ? "\n" : "")).join("");
