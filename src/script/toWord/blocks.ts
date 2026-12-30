// Paragraphs, headings, lists, quotes, tables, and clips that stand on their own.
import { type Piece, pieces } from "./clips";
import { type Context, inline, runs } from "./inline";
import { CLIP, HEADINGS, type List, listIndent } from "./styles";
import { table } from "./tables";
import { el, type Node, twipsOfPoints, val } from "./xml";

/** Where a block stands. */
export interface Place {
  style?: string;
  left: number; // twips
  list?: { id: number; level: number };
  inTable?: boolean;
  numbered?: boolean; // the first paragraph of a list entry has the number
}
interface Settings {
  style?: string;
  pageBreak?: boolean;
  place: Place;
  indent?: number; // points
  align?: string | null;
  border?: string;
}

const START: Place = { left: 0 };
const ALIGN: Record<string, string> = { center: "center", right: "right", justify: "both" };

/** A thin empty line below tables and between clips. Without it Word makes one table of two, and one block of two clips. */
export const GAP = el("p", {}, el("pPr", {}, el("spacing", { before: 0, after: 0, line: 120, lineRule: "exact" })));
const joins = (above: Node, below: Node) => above.type === "table" || (hasClipAt(above, -1) && hasClipAt(below, 0));
const hasClipAt = ({ type, content = [] }: Node, end: 0 | -1) => type === "paragraph" && "clip" in pieces(content).at(end)!;

export class Blocks {
  readonly lists: List[] = [];

  constructor(private context: Context) {}

  write(nodes: Node[], place: Place = START): string {
    return nodes
      .map((node, i) => {
        const gap = i && joins(nodes[i - 1], node) ? GAP : "";
        return gap + this.block(node, i ? { ...place, numbered: false } : place);
      })
      .join("");
  }

  private block(node: Node, place: Place): string {
    switch (node.type) {
      case "paragraph":
        return this.paragraph(node, place);
      case "heading":
        return this.heading(node, place);
      case "bulletList":
      case "orderedList":
        return this.list(node, place);
      case "blockquote":
        return this.write(node.content ?? [], { ...place, style: "Quote" });
      case "horizontalRule":
        return paragraph({ place, border: el("bottom", { val: "single", sz: 6, space: 1, color: "D1D1D6" }) }, "");
      case "table":
        return table(node, (content) => this.write(content, { left: 0, inTable: true }));
      default:
        return this.write(node.content ?? [], place);
    }
  }

  private heading({ attrs, content = [] }: Node, place: Place) {
    const style = HEADINGS[attrs!.level - 1];
    return paragraph(
      { style, place, pageBreak: attrs!.pageBreak, indent: attrs!.indent, align: attrs!.textAlign },
      inline(content, this.context, true),
    );
  }

  private paragraph({ attrs, content = [] }: Node, place: Place) {
    return pieces(content)
      .map((piece, i, all) => {
        const here = { place: i ? { ...place, numbered: false } : place, pageBreak: !i && attrs?.pageBreak };
        if ("clip" in piece) return (i && "clip" in all[i - 1] ? GAP : "") + this.clip(piece, here);
        return paragraph({ ...here, indent: attrs?.indent, align: attrs?.textAlign }, inline(piece.text, this.context));
      })
      .join("");
  }

  private clip({ clip, label }: Extract<Piece, { clip: Node }>, { place, pageBreak }: Settings) {
    const { comments, describe } = this.context;
    const about = describe(clip);
    const line = (style: string, content: string, more = {}) => paragraph({ style, place: { left: place.left }, ...more }, content);
    const said = about.lines.map((words) => line(CLIP.text, runs(words)));
    const first = line(CLIP.label, comments.around(clip, runs(label ?? about.label)), { pageBreak });
    return [first, ...said, line(CLIP.source, runs(`[${about.source}]`))].join("");
  }

  private list({ type, attrs, content = [] }: Node, place: Place) {
    const id = this.lists.push({ ordered: type === "orderedList", start: attrs?.start ?? 1 });
    const level = place.list ? Math.min(place.list.level + 1, 8) : 0;
    return content
      .map((entry) => this.write(entry.content ?? [], { ...place, list: { id, level }, numbered: true, left: listIndent(level).left }))
      .join("");
  }
}

/** The order of the settings is Word's. */
export function paragraph({ style, place, pageBreak, indent = 0, align, border }: Settings, content: string) {
  const isNumbered = place.list && place.numbered;
  const left = place.left + twipsOfPoints(indent);
  const settings = [
    val("pStyle", style ?? place.style ?? (place.list ? "ListParagraph" : undefined)),
    pageBreak ? el("pageBreakBefore") : "",
    isNumbered ? el("numPr", {}, val("ilvl", place.list!.level), val("numId", place.list!.id)) : "",
    border ? el("pBdr", {}, border) : "",
    place.inTable ? el("spacing", { after: 0 }) : "",
    left && !(isNumbered && !indent) ? el("ind", { left, hanging: isNumbered ? listIndent(0).hanging : undefined }) : "",
    val("jc", ALIGN[align ?? ""]),
  ].join("");
  return el("p", {}, settings && el("pPr", {}, settings), content);
}
