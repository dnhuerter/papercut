// Reads the lines of a script and what they look like, for the recognition.
import type { Node as PMNode } from "@tiptap/pm/model";
import { type ClipAttrs, wholeOf } from "../clip/model";
import type { Line } from "./guess";
import { readLabel } from "./label";

/** A paragraph or heading; `pos` is its place in the script. */
export interface ScriptLine extends Line {
  pos: number;
  aiVoice?: string;
}

const TITLE_WORDS = 8;

export function readLines(doc: PMNode): ScriptLine[] {
  const lines: ScriptLine[] = [];
  doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return true;
    const line = readLine(node, pos, parent?.type.name === "blockquote");
    if (line) lines.push(line);
    return false;
  });
  const bold = lines.filter(isBold);
  if (bold.length <= lines.length / 2) for (const line of bold) line.title ||= isShort(line.text);
  return lines;
}

function readLine(node: PMNode, pos: number, quoted: boolean): ScriptLine | null {
  const text = node.textBetween(0, node.content.size, "\n", (leaf) => (leaf.type.name === "hardBreak" ? "\n" : " "));
  const clips = node.children.filter((c) => c.type.name === "clip");
  if (!text.trim()) return clips.length ? { ...EMPTY, pos, wholeClip: clips.every((c) => !!wholeOf(c.attrs as ClipAttrs)) } : null; // a clip on its own ends what came before
  return {
    pos,
    text,
    aiVoice: node.attrs.aiVoice,
    look: [...textLook(node, text), ...paragraphLook(node, text, quoted)].join(" "),
    title: node.type.name === "heading",
    struck: allMarks(node, 0).some((m) => m.type.name === "strike"),
    linked: startsWithLink(node),
    manual: node.attrs.aiVoice ? "host" : node.attrs.role,
  };
}

const EMPTY: Line = { text: "", look: "", title: true, struck: false, linked: false, manual: null };
const isBold = (line: Line) => line.look.split(" ").includes("bold");
const isShort = (text: string) => text.trim().split(/\s+/).length <= TITLE_WORDS && !/[.!?…:"“”]$/.test(text.trim());

/** Bold, italic and colours that all the words have; a label may look different. */
function textLook(node: PMNode, text: string) {
  const label = readLabel(text);
  const marks = allMarks(node, label && !label.alone ? text.indexOf(":") + 1 : 0);
  return marks
    .flatMap(({ type, attrs }) => (type.name === "textStyle" ? [attrs.color, attrs.backgroundColor].filter(Boolean) : type.name))
    .filter(isLook);
}

const isLook = (name: string) => !["comment", "link", "underline", "strike"].includes(name);

/** The marks that the whole text has from a position on, without counting spaces. */
function allMarks(node: PMNode, from: number) {
  const texts: PMNode[] = [];
  node.forEach((child, offset) => {
    if (child.isText && child.text!.slice(Math.max(0, from - offset)).trim()) texts.push(child);
  });
  return texts.length ? texts[0].marks.filter((mark) => texts.every((t) => mark.isInSet(t.marks))) : [];
}

function paragraphLook({ attrs }: PMNode, text: string, quoted: boolean) {
  const align = attrs.textAlign && attrs.textAlign !== "left" && attrs.textAlign !== "justify" ? [attrs.textAlign] : [];
  const indented = quoted || attrs.indent > 0 || text.startsWith("\t");
  return indented ? [...align, "indented"] : align;
}

function startsWithLink({ children }: PMNode) {
  const first = children.find((c) => c.isText && c.text!.trim());
  return !!first && (first.marks.some((m) => m.type.name === "link") || /^\s*(https?:\/\/|www\.)/.test(first.text!));
}
