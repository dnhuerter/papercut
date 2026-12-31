// Reads the lines of the open script with their links and clips, for the quotes that get a clip by themselves.
import type { Node as PMNode } from "@tiptap/pm/model";
import type { NearbyLine } from "../nearby/model";
import { guessedLines } from "../roles/guessed";
import { editor } from "../session";
import { addresses, type LinkedLine } from "./model";

export function readQuoteLines(): (NearbyLine & { pos: number })[] {
  const { doc } = editor.state;
  return guessedLines(doc).map(({ pos, text, guess }) => {
    const node = doc.nodeAt(pos)!;
    const hasClip = node.children.some((child) => child.type.name === "clip");
    return { pos, text, links: linksIn(node), role: guess?.role ?? null, sure: !!guess?.sure, hasClip };
  });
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
