// Addresses that are written out in the script: where they stand and where they lead. Pure functions.
import type { JSONContent } from "@tiptap/core";
import { addresses } from "../links/model";

export interface WrittenLink {
  from: number;
  to: number;
  href: string;
}

const SHORT = /(?<![\w.@/-])www\.[^\s<>"“”„«»]+\.[^\s<>"“”„«»]+/gi;
const MAIL = /(?<![\w.+@/-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.\p{L}{2,}/gu;

export function writtenLinks(text: string): WrittenLink[] {
  const links: WrittenLink[] = [];
  const add = (from: number, length: number, href: string) => {
    if (links.every((link) => from + length <= link.from || from >= link.to)) links.push({ from, to: from + length, href });
  };
  let at = 0;
  for (const address of addresses(text)) {
    const from = text.indexOf(address, at);
    at = from + address.length;
    if (/\/\/[^/]/.test(address)) add(from, address.length, address);
  }
  for (const { 0: found, index } of text.matchAll(SHORT)) {
    const [href] = addresses(`https://${found}`); // without the full stop or bracket behind it
    add(index, href.length - "https://".length, href);
  }
  for (const { 0: found, index } of text.matchAll(MAIL)) add(index, found.length, `mailto:${found}`);
  return links.sort((a, b) => a.from - b.from);
}

/** Older versions let the link of an address grow over the bracket typed behind it. Without its mark the address is found again. */
export function withoutGrownLinks(node: JSONContent): JSONContent {
  const { text = "", content, marks } = node;
  if (content) return { ...node, content: content.map(withoutGrownLinks) };
  return marks ? { ...node, marks: marks.filter((mark) => mark.type !== "link" || !hasGrown(text, mark.attrs?.href)) } : node;
}

function hasGrown(text: string, href?: string) {
  const [link] = writtenLinks(text);
  return link?.from === 0 && link.to < text.length && writtenLinks(href ?? "")[0]?.href === link.href;
}
