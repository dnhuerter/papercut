// Reads the text and the clips of every line, for the plan of the table read.
import type { Node as PMNode } from "@tiptap/pm/model";
import type { ClipAttrs } from "../clip/model";
import { guessedLines } from "../roles/guessed";
import type { PlannedLine } from "./plan";

export const plannedLines = (doc: PMNode, from = 0): PlannedLine[] =>
  guessedLines(doc)
    .filter(({ pos }) => pos + doc.nodeAt(pos)!.nodeSize > from)
    .map(({ pos, guess, aiVoice }) => ({ pos, guess, aiVoice, parts: partsOf(doc.nodeAt(pos)!, pos, from) }));

function partsOf(line: PMNode, pos: number, from: number) {
  const parts: PlannedLine["parts"] = [];
  line.forEach((node, offset) => {
    const skip = Math.max(0, from - pos - 1 - offset);
    if (skip >= node.nodeSize) return;
    if (node.type.name === "clip") return void parts.push({ pos: pos + 1 + offset, clip: node.attrs as ClipAttrs });
    if (node.marks.some((mark) => mark.type.name === "strike")) return;
    const text = node.isText ? node.text!.slice(skip) : " ";
    const last = parts.length - 1;
    if (typeof parts[last] === "string") parts[last] += text;
    else parts.push(text);
  });
  return parts;
}
