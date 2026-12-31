// Reads the lines of the open script with their links and clips, for the quotes that get a clip by themselves.
import type { Node as PMNode } from "@tiptap/pm/model";
import { type ClipAttrs, wholeOf } from "../clip/model";
import type { NearbyLine } from "../nearby/model";
import { guessedLines } from "../roles/guessed";
import { editor } from "../session";
import { addresses, type LinkedLine } from "./model";

export function readQuoteLines(): (NearbyLine & { pos: number })[] {
  const { doc } = editor.state;
  let end = 0;
  return guessedLines(doc).map(({ pos, text, guess }) => {
    const node = doc.nodeAt(pos)!;
    const clips = node.children.filter((child) => child.type.name === "clip");
    const hasClip = clips.length > 0;
    const wholeOfLink = clips.length === 1 ? wholeOf(clips[0].attrs as ClipAttrs) : null;
    const passageOf = (clips[0]?.attrs as ClipAttrs | undefined)?.meta?.passageOf ?? null;
    const blanks = blankLines(doc, end, pos);
    end = pos + node.nodeSize;
    const clipText = clips.map((clip) => clip.attrs.text).join(" ");
    return { pos, blanks, clipText, wholeOfLink, passageOf, text, links: linksIn(node), role: guess?.role ?? null, sure: !!guess?.sure, hasClip };
  });
}

/** Empty lines between two places. */
function blankLines(doc: PMNode, from: number, to: number) {
  let count = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && pos >= from && pos < to) count++;
  });
  return count;
}

function linksIn(node: PMNode) {
  const links: LinkedLine["links"] = [];
  for (const { text, marks } of node.children) {
    const address = marks.find((mark) => mark.type.name === "link")?.attrs.href;
    const written = addresses(text ?? "");
    if (/^https?:/i.test(address ?? "") && !written.length) links.push({ address, text: text! });
    else links.push(...written.map((found) => ({ address: found, text: "" })));
  }
  return links;
}
