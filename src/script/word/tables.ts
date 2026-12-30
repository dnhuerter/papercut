// Column widths and cell colours of Word tables. mammoth keeps only the cells, so every table gets a number as its style.
import { all, child, children, create, settingsOf, setValue, value } from "./file";
import { fill } from "./looks";

interface Cell {
  background?: string;
  widths: number[]; // px, one per column it covers
}
export type TableLook = Cell[][]; // rows of cells

const TWIPS = 15; // per px
export const TEXT_WIDTH = 602; // px between the margins, as in PAPER and page.css

export function markTables(part: Document): TableLook[] {
  return all(part, "tbl").map((table, i) => {
    const look = readTable(table);
    const settings = settingsOf(table, "tblPr");
    child(settings, "tblStyle")?.remove();
    const style = create(table, "tblStyle");
    setValue(style, `table${i}`);
    settings.prepend(style);
    return look;
  });
}

export const tableStyles = (tables: TableLook[]) => tables.map((_, i) => `table.table${i} => table.table${i}:fresh`);

export function applyTables(body: HTMLElement, tables: TableLook[]) {
  for (const [i, look] of tables.entries()) {
    const rows = [...(body.querySelector<HTMLTableElement>(`table.table${i}`)?.rows ?? [])];
    // if mammoth left something out, the looks would end up in the wrong cells
    if (rows.length !== look.length || rows.some((row, r) => row.cells.length !== look[r].length)) continue;
    for (const [r, row] of rows.entries()) for (const [c, cell] of [...row.cells].entries()) applyCell(cell, look[r][c]);
  }
}

function applyCell(el: HTMLElement, { background, widths }: Cell) {
  el.style.backgroundColor = background ?? "";
  if (widths.length && widths.every(Boolean)) el.setAttribute("colwidth", widths.join(","));
}

function readTable(table: Element): TableLook {
  const columns = columnWidths(table);
  return ownCells(table).map((row) =>
    row.map(({ el, column, span }) => ({
      background: fill(value(child(child(el, "tcPr"), "shd"), "fill")),
      widths: columns.slice(column, column + span),
    })),
  );
}

/** The cells of every row, without those that only go on with the one above. */
export function ownCells(table: Element) {
  const above = new Set<number>(); // columns that have a cell a merged one can belong to
  return children(table, "tr").map((row) => {
    const cells: { el: Element; column: number; span: number }[] = [];
    let column = 0;
    for (const el of children(row, "tc")) {
      const settings = child(el, "tcPr");
      const span = Number(value(child(settings, "gridSpan"))) || 1;
      const merge = child(settings, "vMerge");
      if (!merge || value(merge) === "restart" || !above.has(column)) cells.push({ el, column, span });
      above.add(column);
      column += span;
    }
    return cells;
  });
}

/** In px, made to fit between the margins. */
function columnWidths(table: Element) {
  const widths = children(child(table, "tblGrid"), "gridCol").map((c) => Number(value(c, "w")) / TWIPS || 0);
  const scale = Math.min(1, TEXT_WIDTH / widths.reduce((sum, w) => sum + w, 0));
  return widths.map((w) => Math.floor(w * scale));
}
