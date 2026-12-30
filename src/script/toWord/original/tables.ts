// Tables keep their rows and cells from the original file, only the text in them changes. Rows can be added and removed.
import type { Node as PMNode } from "@tiptap/pm/model";
import { all, children } from "../../word/file";
import { ownCells } from "../../word/tables";
import { align } from "./align";
import type { Place } from "./baseline";

interface Cell {
  node: PMNode;
  pos: number; // of what is inside
}
type Row = Cell[];

/** A cell of the file, with what was in it and what is in it now. */
export interface CellPair {
  element: Element;
  before: Cell;
  now: PMNode;
  places: Place[];
}
export interface TablePlan {
  cells: CellPair[];
  added: { element: Element; above: Element | null }[];
  removed: Element[];
}
const ONCE = ["bookmarkStart", "bookmarkEnd", "commentRangeStart", "commentRangeEnd", "commentReference"]; // cannot be in a file twice

/** Null if columns were added or cells joined: then the table has to be written anew. */
export function planTable(table: Element, before: Cell, now: PMNode, places: Place[]): TablePlan | null {
  const [old, rows] = [rowsOf(before), rowsOf({ node: now, pos: 0 })];
  const elements = children(table, "tr");
  const cells = ownCells(table).map((row) => row.map(({ el }) => el));
  if (elements.length !== old.length || cells.some((row, i) => row.length !== old[i].length)) return null;
  const from = pairRows(old, rows);
  if (!from) return null;

  const plan: TablePlan = { cells: [], added: [], removed: elements.filter((_, i) => !from.some((f) => f.row === i && !f.isNew)) };
  let above: Element | null = null;
  for (const [i, { row, isNew }] of from.entries()) {
    const copy = isNew ? copyRow(elements[row], places) : null;
    const texts = copy ? children(copy.element, "tc") : cells[row];
    if (copy) plan.added.push({ element: copy.element, above });
    plan.cells.push(...rows[i].map((cell, c) => ({ element: texts[c], before: old[row][c], now: cell.node, places: copy?.places ?? places })));
    above = copy?.element ?? elements[row];
  }
  return plan;
}

/** For every row the one in the file that it was, or that it is copied from. */
function pairRows(old: Row[], now: Row[]): { row: number; isNew: boolean }[] | null {
  const fits = (a: Row | undefined, b: Row) => !!a && shape(a) === shape(b);
  if ([...old, ...now].some((row) => row.some(({ node }) => node.attrs.rowspan > 1)))
    return old.length === now.length && now.every((row, i) => fits(old[i], row)) ? now.map((_, row) => ({ row, isNew: false })) : null;
  let last = 0;
  const rows = align(old.map(line), now.map(line)).map((found, i) => {
    if (found >= 0) last = found;
    if (found >= 0 && fits(old[found], now[i])) return { row: found, isNew: false };
    const near = old.map((_, n) => n).sort((a, b) => Math.abs(a - last) - Math.abs(b - last));
    return { row: near.find((n) => fits(old[n], now[i])) ?? -1, isNew: true };
  });
  return rows.every(({ row }) => row >= 0) ? rows : null;
}

const shape = (row: Row) => row.map(({ node }) => node.attrs.colspan).join();
const line = (row: Row) => ({
  key: JSON.stringify(row.map(({ node }) => node.toJSON())),
  text: row.map(({ node }) => node.textBetween(0, node.content.size, " ")).join(" "),
});

function rowsOf({ node, pos }: Cell): Row[] {
  const rows: Row[] = [];
  node.forEach((row, offset) => {
    const cells: Row = [];
    row.forEach((cell, inside) => cells.push({ node: cell, pos: pos + offset + inside + 2 }));
    rows.push(cells);
  });
  return rows;
}

function copyRow(row: Element, places: Place[]) {
  const element = row.cloneNode(true) as Element;
  const [from, to] = [row, element].map((el) => [...el.getElementsByTagName("*")]);
  const copied = places.flatMap(({ pos, element: el }) => (row.contains(el) ? [{ pos, element: to[from.indexOf(el)] }] : []));
  for (const name of ONCE) for (const el of all(element, name)) el.remove();
  for (const el of [element, ...to]) for (const { name } of [...el.attributes]) if (/:(paraId|textId)$/.test(name)) el.removeAttribute(name);
  return { element, places: copied };
}
