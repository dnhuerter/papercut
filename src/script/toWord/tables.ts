// Tables. In the app a cell that reaches down stands in the first row only, Word wants it in every row it covers.
import { fill } from "./looks";
import { el, type Node, twips, val } from "./xml";

interface Cell {
  node?: Node; // missing where a cell from above goes on
  span: number; // columns
  rows: number; // that it covers from here on
}

const TEXT_WIDTH = 602; // px between the margins
const NARROWEST = 40; // px

export function table({ content: rows = [] }: Node, write: (content: Node[]) => string) {
  const columns = columnWidths(rows[0]?.content ?? []);
  const written = fullRows(rows, columns.length).map((cells, i) => {
    let column = 0;
    const xml = cells.map((cell) => {
      const width = sum(columns.slice(column, column + cell.span));
      column += cell.span;
      return writeCell(cell, width, write);
    });
    const isHeader = rows[i].content?.every((cell) => cell.type === "tableHeader");
    return el("tr", {}, el("trPr", {}, el("cantSplit"), isHeader ? el("tblHeader") : ""), ...xml);
  });
  return el("tbl", {}, settings(sum(columns)), el("tblGrid", {}, ...columns.map((w) => el("gridCol", { w }))), ...written);
}

/** Every row with all its cells, also those that a cell above covers. */
function fullRows(rows: Node[], columns: number): Cell[][] {
  let above = new Map<number, Cell>(); // by column
  return rows.map(({ content = [] }) => {
    const waiting = [...content];
    const cells: Cell[] = [];
    const reaching = new Map<number, Cell>();
    for (let column = 0; column < columns; column += cells.at(-1)!.span) {
      const cell = above.get(column) ?? cellOf(waiting.shift());
      cells.push(cell);
      if (cell.rows > 1) reaching.set(column, { span: cell.span, rows: cell.rows - 1 });
    }
    above = reaching;
    return cells;
  });
}

const cellOf = (node: Node = { type: "tableCell" }): Cell => ({ node, span: node.attrs?.colspan ?? 1, rows: node.attrs?.rowspan ?? 1 });

function writeCell({ node, span, rows }: Cell, width: number, write: (content: Node[]) => string) {
  const merge = node ? rows > 1 && val("vMerge", "restart") : el("vMerge");
  const look = [el("tcW", { w: width, type: "dxa" }), span > 1 && val("gridSpan", span), merge, fill(node?.attrs?.background)];
  const content = node?.content ?? [];
  const end = !content.length || content.at(-1)!.type === "table" ? el("p") : ""; // a cell has to end with a paragraph
  return el("tc", {}, el("tcPr", {}, ...look.filter((s) => s !== false)), write(content) + end);
}

function settings(width: number) {
  const sides = ["top", "left", "bottom", "right"];
  const line = { val: "single", sz: 4, space: 0, color: "A6A6A6" };
  const borders = [...sides, "insideH", "insideV"].map((side) => el(side, line));
  const margins = sides.map((side, i) => el(side, { w: i % 2 ? 110 : 60, type: "dxa" }));
  return el(
    "tblPr",
    {},
    el("tblW", { w: width, type: "dxa" }),
    el("tblBorders", {}, ...borders),
    el("tblLayout", { type: "fixed" }),
    el("tblCellMar", {}, ...margins),
  );
}

/** In twips. Columns that have no width share what is left. */
function columnWidths(cells: Node[]) {
  const known = cells.flatMap(({ attrs }) => Array.from({ length: attrs?.colspan ?? 1 }, (_, i): number => attrs?.colwidth?.[i] || 0));
  const open = known.filter((w) => !w).length;
  const share = Math.max(NARROWEST, (TEXT_WIDTH - sum(known)) / open);
  return known.map((w) => twips(w || share));
}

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);
