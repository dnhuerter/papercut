// Writes single blocks into the original file: changes a paragraph in place, or makes a new one that looks like
// those around it.
import { all, child, children, create } from "../../word/file";
import { Blocks, type Place } from "../blocks";
import { type Context, inline } from "../inline";
import { listIndent } from "../styles";
import type { Node } from "../xml";
import type { Block } from "./baseline";
import type { Package } from "./package";
import { borrow, changeLooks, settingsIn } from "./settings";
import { clear, Strand } from "./strand";
import { hasComments, kindOf, lookOf, looksOf, slice, type Token, tokensOf, type Unit } from "./units";

const NO_LOOKS = { align: null, indent: 0, pageBreak: false };

export class Writer {
  readonly blocks: Blocks;
  changed = false;
  private numbers = new Map<number, number>(); // the lists that are new in the file, by their key
  private strands = new Map<Element, Strand | null>();

  constructor(
    readonly context: Context,
    private file: Package,
  ) {
    this.blocks = new Blocks(context);
  }

  /** The paragraph as the app would write it into a file of its own. */
  fresh(unit: Unit, inTable: boolean): Element[] {
    return this.file.elements(this.blocks.write([unit.node], { ...this.placeOf(unit), inTable }));
  }

  /** A new paragraph with the settings of one that is there. */
  like(model: Block, unit: Unit): Element {
    const paragraph = create(model.elements[0], "p");
    borrow(model.elements[0], paragraph);
    changeLooks(paragraph, { ...looksOf(model.node), pageBreak: false }, looksOf(unit.node));
    paragraph.append(...this.text(unit.node.content ?? [], [model], this.context));
    return paragraph;
  }

  /** Only what is different is written again. `model` has the settings for a paragraph that became something else. */
  change(block: Block, unit: Unit, model: Block | undefined) {
    const [paragraph] = block.elements;
    const [old, now] = [tokensOf(block.node.content), tokensOf(unit.node.content)];
    if (kindOf(block) !== kindOf(unit)) this.changeKind(paragraph, unit, model);
    else if (JSON.stringify(looksOf(block.node)) !== JSON.stringify(looksOf(unit.node)))
      this.edited(() => changeLooks(paragraph, looksOf(block.node), looksOf(unit.node)));
    if (!isSame(old, now)) this.edited(() => this.changeText(block, unit.node.content ?? [], old, now));
    if (hasComments(unit.node)) this.edited(() => this.addComments(paragraph, unit.node.content ?? [], now));
  }

  /** The title has a field of its own in the app. */
  changeTitle(paragraph: Element, before: string, title: string) {
    const content = (text: string): Node[] => [{ type: "text", text }];
    const node = { type: "paragraph", content: content(before) };
    this.edited(() => this.changeText({ node, elements: [paragraph] }, content(title), tokensOf(content(before)), tokensOf(content(title))));
  }

  edited(change: () => void) {
    this.changed = true;
    change();
  }

  private changeText(block: Pick<Block, "node" | "elements">, content: Node[], old: Token[], now: Token[]) {
    const [paragraph] = block.elements;
    const strand = Strand.read(paragraph, old);
    const silent = { ...this.context, comments: { ...this.context.comments, around: (_: Node, xml: string) => xml } }; // they follow in `addComments`
    if (!strand) {
      const written = this.text(content, [block], silent);
      clear(paragraph);
      return paragraph.append(...written);
    }
    const [from, to] = strand.widen(...difference(old, now));
    const part = slice(content, from, now.length - (old.length - to));
    strand.replace(from, to, this.text(part, [block], silent, from));
  }

  private addComments(paragraph: Element, content: Node[], now: Token[]) {
    const strand = Strand.read(paragraph, now);
    let at = 0;
    for (const node of content) {
      const { before, after } = this.context.comments.marks(node);
      const end = at + tokensOf([node]).length;
      if (before) this.insert(paragraph, strand, at, before, true);
      if (after) this.insert(paragraph, strand, end, after, false);
      at = end;
    }
  }

  /** Around the whole paragraph if the place in it cannot be found. */
  private insert(paragraph: Element, strand: Strand | null, at: number, xml: string, isStart: boolean) {
    const marks = this.file.elements(xml);
    if (strand) strand.insert(at, marks);
    else if (isStart) settingsIn(paragraph).after(...marks);
    else paragraph.append(...marks);
  }

  private changeKind(paragraph: Element, unit: Unit, model: Block | undefined) {
    this.changed = true;
    const from = model?.elements[0] ?? this.fresh({ ...unit, node: { ...unit.node, content: [] } }, false)[0];
    borrow(from, paragraph);
    changeLooks(paragraph, model ? { ...looksOf(model.node), pageBreak: false } : NO_LOOKS, looksOf(unit.node));
  }

  /** Text that has the same look as some in one of these blocks gets its settings, too. */
  private text(content: Node[], blocks: Pick<Block, "node" | "elements">[], context: Context, near = 0): Element[] {
    const look = (node: Node) => {
      for (const block of blocks) {
        const settings = this.strandOf(block)?.settings(lookOf(node), near) ?? (lookOf(node) ? undefined : ofEmpty(block.elements[0]));
        if (settings) return new XMLSerializer().serializeToString(settings);
      }
      return undefined;
    };
    return this.file.elements(inline(content, { ...context, look }));
  }

  /** Read from a copy, because reading takes the runs apart. */
  private strandOf({ node, elements: [paragraph] }: Pick<Block, "node" | "elements">) {
    if (!this.strands.has(paragraph)) this.strands.set(paragraph, Strand.read(paragraph.cloneNode(true) as Element, tokensOf(node.content)));
    return this.strands.get(paragraph)!;
  }

  private placeOf({ list, quote }: Unit): Place {
    const place = { left: 0, ...(quote && { style: "Quote" }) };
    if (!list) return place;
    if (!this.numbers.has(list.key)) this.numbers.set(list.key, this.blocks.lists.push(list));
    return { ...place, left: listIndent(list.level).left, list: { id: this.numbers.get(list.key)!, level: list.level }, numbered: list.numbered };
  }
}

/** An empty paragraph says how text in it will look. */
function ofEmpty(paragraph: Element) {
  if (all(paragraph, "r").length) return undefined;
  const settings = child(child(paragraph, "pPr"), "rPr")?.cloneNode(true) as Element | undefined;
  for (const name of ["ins", "del", "rPrChange"]) for (const el of children(settings, name)) el.remove();
  return settings;
}

const isSame = (a: Token[], b: Token[]) => a.length === b.length && a.every((token, i) => equal(token, b[i]));
const equal = (a: Token, b: Token) => a.ch === b.ch && a.look === b.look;

/** The part of the old text that is not in the new one: from where they differ to where they are the same again. */
export function difference(old: Token[], now: Token[]): [number, number] {
  const most = Math.min(old.length, now.length);
  let start = 0;
  while (start < most && equal(old[start], now[start])) start++;
  let end = 0;
  while (end < most - start && equal(old[old.length - 1 - end], now[now.length - 1 - end])) end++;
  return [start, old.length - end];
}
