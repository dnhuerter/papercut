// The script as a row of units, the way Word sees it: every paragraph for itself, also in lists, and every table and
// clip. Pure functions.
import type { Node as PMNode } from "@tiptap/pm/model";
import { pieces } from "../clips";
import { type Node, plainText } from "../xml";

export interface List {
  key: number; // the same for all entries of one list
  ordered: boolean;
  start: number;
  level: number;
  numbered: boolean; // the first paragraph of an entry has the number
}
export interface Unit {
  node: Node;
  source: PMNode;
  pos: number; // from here to `end` in the script
  end: number;
  list?: List;
  quote: boolean;
  isClip: boolean;
  key: string; // the same for units that look the same
  text: string;
}

type Around = Pick<Unit, "list" | "quote">;

/** `start` is the position of the first child. */
export function unitsOf(parent: PMNode, start = 0, around: Around = { quote: false }): Unit[] {
  const units: Unit[] = [];
  parent.forEach((child, offset) => {
    const pos = start + offset;
    if (child.type.name === "blockquote") units.push(...unitsOf(child, pos + 1, { ...around, quote: true }));
    else if (/List$/.test(child.type.name)) units.push(...entriesOf(child, pos, around));
    else units.push(...readBlock(child, pos, around));
  });
  return units;
}

function entriesOf(list: PMNode, pos: number, around: Around) {
  const units: Unit[] = [];
  const about = { key: pos, ordered: list.type.name === "orderedList", start: list.attrs.start ?? 1, level: around.list ? around.list.level + 1 : 0 };
  list.forEach((entry, offset) => {
    const inside = unitsOf(entry, pos + offset + 2, { ...around, list: { ...about, numbered: true } });
    units.push(...inside.map((unit, i) => (i && unit.list?.key === pos ? withKey({ ...unit, list: { ...unit.list, numbered: false } }) : unit)));
  });
  return units;
}

/** A paragraph is taken apart where a clip is set apart from it. */
function readBlock(source: PMNode, pos: number, around: Around): Unit[] {
  const node: Node = source.toJSON();
  const place = { source, pos, end: pos + source.nodeSize, ...around };
  const unit = (part: Node, isClip = false) => withKey({ ...place, node: part, isClip, text: textOf(part), key: "" });
  if (node.type !== "paragraph") return [unit(node)];
  return pieces(node.content ?? []).map((piece, i) => {
    const attrs = i ? { ...node.attrs, pageBreak: false } : node.attrs;
    if ("text" in piece) return unit({ ...node, attrs, content: piece.text });
    const label: Node[] = piece.label ? [{ type: "text", text: piece.label }] : [];
    return unit({ ...node, attrs, content: [...label, piece.clip] }, true);
  });
}

const withKey = (unit: Unit): Unit => ({ ...unit, key: JSON.stringify([kindOf(unit), looksOf(unit.node), contentKey(unit.node)]) });
const textOf = (node: Node): string => (node.content ? plainText(node.content) || node.content.map(textOf).join(" ") : (node.text ?? ""));

/** What a paragraph is: units of the same kind can take over each other's settings. */
export const kindOf = ({ node, list, quote }: Unit) =>
  [node.type, node.attrs?.level, quote && "quote", list && [list.ordered, list.level, list.numbered]].flat().join();

export interface Looks {
  align: string | null;
  indent: number;
  pageBreak: boolean;
}
export const looksOf = ({ attrs }: Node): Looks => ({
  align: attrs?.textAlign === "left" ? null : (attrs?.textAlign ?? null),
  indent: attrs?.indent ?? 0,
  pageBreak: !!attrs?.pageBreak,
});

// ---------- text ----------
export interface Token {
  ch: string;
  look: string;
}
const OBJECT = "\uFFFC"; // stands for a picture or a clip
const CELL_LOOKS = ["colspan", "rowspan", "background"];

/** The text letter by letter, each with its look. Comments don't belong to the look. */
export const tokensOf = (content: Node[] = []): Token[] =>
  content.flatMap((node) => {
    const look = lookOf(node);
    return [...letters(node)].map((ch) => ({ ch, look: ch === OBJECT ? look + JSON.stringify(node.attrs) : look }));
  });

const letters = ({ type, text = "" }: Node) => (type === "text" ? text.split("") : [type === "hardBreak" ? "\n" : OBJECT]);

export function lookOf({ marks = [] }: Node) {
  const looks = marks.filter((m) => m.type !== "comment").map(({ type, attrs }) => [type, type === "link" ? attrs?.href : (attrs ?? null)]);
  return looks.length ? JSON.stringify(looks.sort((a, b) => (a[0] < b[0] ? -1 : 1))) : "";
}

/** The part of the text between two letters. */
export function slice(content: Node[], from: number, to: number): Node[] {
  let at = 0;
  return content.flatMap((node) => {
    const start = at;
    at += letters(node).length;
    if (at <= from || start >= to) return [];
    return node.type === "text" ? { ...node, text: node.text!.slice(Math.max(0, from - start), to - start) } : node;
  });
}

function contentKey({ type, attrs, content = [] }: Node): unknown {
  if (!/^table/.test(type ?? "")) return runsOf(tokensOf(content));
  const cells = content.map((child) => (/^table/.test(child.type!) ? contentKey(child) : [child.type, looksOf(child), contentKey(child)]));
  return [type, CELL_LOOKS.map((name) => attrs?.[name] ?? null), cells];
}

/** Neighbours with the same look belong together, however the editor has cut them. */
function runsOf(tokens: Token[]) {
  const runs: [string, string][] = [];
  for (const { ch, look } of tokens) {
    const last = runs.at(-1);
    if (last?.[0] === look) last[1] += ch;
    else runs.push([look, ch]);
  }
  return runs;
}

export const hasComments = (node: Node): boolean => !!node.marks?.some((m) => m.type === "comment") || !!node.content?.some(hasComments);
