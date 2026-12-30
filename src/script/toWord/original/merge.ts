// Brings the blocks of the script into the original file, for the whole text and for every cell of a table.
// Blocks without a change are not touched, so everything the app does not know stays with them.
import { child, children } from "../../word/file";
import { GAP } from "../blocks";
import { align } from "./align";
import { type Block, locate, type Place } from "./baseline";
import type { Package } from "./package";
import { removeBlock } from "./settings";
import { planTable } from "./tables";
import { hasComments, kindOf, lookOf, type Unit, unitsOf } from "./units";
import type { Writer } from "./writer";

export class Merge {
  constructor(
    private writer: Writer,
    private file: Package,
    private places: Place[],
  ) {}

  /** `box` is the body of the document or a cell. */
  into(box: Element, before: Block[], script: Unit[]) {
    const now = withoutEnd(script, before);
    const old = align(before, now).map((i) => before[i] as Block | undefined);
    const apart = takenApart(before, now, old);
    const kept = new Set<Block>();
    let last: Element | null = null;
    for (const [i, unit] of now.entries()) {
      const block = old[i];
      const models = this.modelsFor(unit, i, before, now, old);
      if (block && this.stays(block, unit, apart) && this.keep(block, unit, models[0])) {
        kept.add(block);
        if (block.elements.length) last = outermost(block.elements[0], box) ?? last;
        continue;
      }
      const written = this.write(unit, models, box);
      if (unit.isClip && now[i - 1]?.isClip) written.unshift(...this.file.elements(GAP));
      this.writer.edited(() => put(written, last, box, before));
      last = written.at(-1) ?? last;
    }
    this.removeOthers(before, kept);
    if (box.localName === "tc" && box.lastElementChild?.localName !== "p") box.append(...this.file.elements("<w:p/>"));
  }

  private removeOthers(before: Block[], kept: Set<Block>) {
    const stay = new Set([...kept].flatMap((block) => block.elements));
    const gone = new Set(before.filter((block) => !kept.has(block)).flatMap((block) => block.elements));
    for (const el of gone) if (!stay.has(el)) this.writer.edited(() => removeBlock(el));
  }

  /** Clips are always written, so that they are marked as such. */
  private stays(block: Block, unit: Unit, apart: Set<Element>) {
    if (unit.isClip || block.isClip) return false;
    if (!block.elements.length) return block.key === unit.key; // the import lists footnotes below the text, in the file they have a part of their own
    if ((block.node.type === "table") !== (unit.node.type === "table")) return false;
    return block.elements.length === 1 && !apart.has(block.elements[0]);
  }

  /** False if the block has to be written anew. */
  private keep(block: Block, unit: Unit, model: Block | undefined) {
    if (block.key === unit.key && !hasComments(unit.node)) return true;
    if (unit.node.type === "table") return this.table(block, unit);
    this.writer.change(block, unit, model);
    return true;
  }

  private write(unit: Unit, models: Block[], box: Element): Element[] {
    const isText = !unit.isClip && /^(paragraph|heading)$/.test(unit.node.type!);
    return isText && models.length ? [this.writer.like(models[0], unit)] : this.writer.fresh(unit, box.localName === "tc");
  }

  /** Blocks of the same kind in the file, the best one first: with the same look, and close by. */
  private modelsFor(unit: Unit, i: number, before: Block[], now: Unit[], old: (Block | undefined)[]) {
    if (unit.isClip || unit.node.type === "table") return [];
    const above = old.slice(0, i).filter(Boolean).at(-1);
    const at = above ? before.indexOf(above) : 0;
    const inList = new Set(now.flatMap((other, n) => (other.list && other.list.key === unit.list?.key ? (old[n] ?? []) : [])));
    const look = firstLook(unit);
    const rank = (block: Block) => (firstLook(block) === look ? 0 : before.length) + Math.abs(before.indexOf(block) - at);
    return before
      .filter((b) => !b.isClip && b.elements.length === 1 && kindOf(b) === kindOf(unit) && (!unit.list?.ordered || inList.has(b)))
      .sort((a, b) => rank(a) - rank(b));
  }

  private table(block: Block, unit: Unit) {
    const [table] = block.elements;
    const plan = planTable(table, { node: block.source, pos: block.pos + 1 }, unit.source, this.places);
    if (!plan) return false;
    if (plan.added.length || plan.removed.length) this.writer.changed = true;
    for (const { element, above } of plan.added) {
      if (above) above.after(element);
      else children(table, "tr")[0].before(element);
    }
    for (const row of plan.removed) row.remove();
    for (const { element, before, now, places } of plan.cells) {
      const blocks = locate(unitsOf(before.node, before.pos), places);
      const [first, ...others] = children(element, "p");
      // the import leaves an empty paragraph out, but here it is the one that is written into
      if (blocks.length === 1 && !blocks[0].elements.length && first && !others.length) blocks[0].elements = [first];
      new Merge(this.writer, this.file, places).into(element, blocks, unitsOf(now));
    }
    return true;
  }
}

/** The editor keeps an empty paragraph below a table or list at the end, so that one can write there. */
function withoutEnd(units: Unit[], before: Block[]) {
  const isEmpty = (unit: Unit | undefined) => unit?.node.type === "paragraph" && !unit.node.content?.length;
  return units.length > 1 && isEmpty(units.at(-1)) && !isEmpty(before.at(-1)) ? units.slice(0, -1) : units;
}

const firstLook = ({ node }: Unit) => lookOf(node.content?.[0] ?? {});

/** Paragraphs that are several blocks in the script, if one of these has changed. They cannot be changed in place. */
function takenApart(before: Block[], now: Unit[], old: (Block | undefined)[]) {
  const same = new Set(old.filter((block, i) => block?.key === now[i].key && !hasComments(now[i].node)));
  const seen = new Set<Element>();
  const several = new Set(before.flatMap((b) => b.elements).filter((el) => seen.has(el) || !seen.add(el)));
  return new Set(before.filter((block) => !same.has(block)).flatMap((block) => block.elements.filter((el) => several.has(el))));
}

/** The block that holds this one, for text in a box. */
function outermost(el: Element, box: Element) {
  let outer: Element | null = el;
  while (outer?.parentElement?.closest("txbxContent") && box.contains(outer)) outer = outer.parentElement.closest("txbxContent")!.closest("p");
  return outer;
}

function put(written: Element[], last: Element | null, box: Element, before: Block[]) {
  if (last) return last.after(...written);
  const first = before.find((block) => block.elements.length);
  if (first) return outermost(first.elements[0], box)!.before(...written);
  const settings = child(box, "tcPr");
  if (settings) settings.after(...written);
  else box.prepend(...written);
}
