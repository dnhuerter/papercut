// Reads the text and the clips of every line, for the plan of the table read.
import type { Node as PMNode } from "@tiptap/pm/model";
import type { ClipAttrs } from "../clip/model";
import { guessedLines } from "../roles/guessed";
import type { PlannedLine } from "./plan";

export const plannedLines = (doc: PMNode): PlannedLine[] =>
  guessedLines(doc).map(({ pos, guess }) => ({ pos, guess, parts: partsOf(doc.nodeAt(pos)!, pos) }));

function partsOf(line: PMNode, pos: number) {
  const parts: PlannedLine["parts"] = [];
  line.forEach((node, offset) => {
    if (node.type.name === "clip") return void parts.push({ pos: pos + 1 + offset, clip: node.attrs as ClipAttrs });
    if (node.marks.some((mark) => mark.type.name === "strike")) return;
    const text = node.isText ? node.text! : " ";
    const last = parts.length - 1;
    if (typeof parts[last] === "string") parts[last] += text;
    else parts.push(text);
  });
  return parts;
}
