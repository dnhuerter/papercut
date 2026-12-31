// The original file as the import shows it, and for every block where it stands in the file. Comparing this with the
// script tells what was changed. It is read again for every export, so the script has to keep nothing for it.
import { elementFromString } from "@tiptap/core";
import { type Schema, DOMParser as ScriptParser } from "@tiptap/pm/model";
import { importFile } from "../../import";
import { withHyperlinks } from "../../web/view";
import { all } from "../../word/file";
import { type Unit, unitsOf } from "./units";

export interface Block extends Unit {
  elements: Element[]; // more than one if Word shows several paragraphs as one
}
export interface Place {
  pos: number;
  element: Element;
}
export interface Baseline {
  title: string;
  titleIn: Element | undefined; // missing if the title is only the name of the file
  blocks: Block[];
  places: Place[];
}

export async function readBaseline(file: File, text: Document, schema: Schema): Promise<Baseline> {
  const { title, html, titleOrigin } = await importFile(file, true);
  const body = elementFromString(html);
  const [paragraphs, tables] = [all(text, "p"), all(text, "tbl")];
  const marks = [
    ...[...body.querySelectorAll<HTMLElement>("[data-origin]")].flatMap((el) =>
      el.dataset.origin!.split(" ").map((n) => ({ node: el, offset: 0, element: paragraphs[Number(n)] })),
    ),
    ...[...body.querySelectorAll("table")].map((el) => ({ node: el, offset: 0, element: tables[Number(/table(\d+)/.exec(el.className)?.[1])] })),
  ];
  const doc = withHyperlinks(ScriptParser.fromSchema(schema).parse(body, { findPositions: marks })); // as in the script, so they are no change
  const places = (marks as (Partial<Place> & { element: Element })[]).filter((m): m is Place => m.pos !== undefined && !!m.element);
  return { title, titleIn: paragraphs[Number(titleOrigin ?? -1)], blocks: locate(unitsOf(doc), places), places };
}

/** A paragraph starts where its unit does, one in a table belongs to the cell and not to the table. */
export const locate = (units: Unit[], places: Place[]): Block[] =>
  units.map((unit) => {
    const name = unit.node.type === "table" ? "tbl" : "p";
    const inside = places.filter(({ pos, element }) => element.localName === name && unit.pos <= pos && pos < unit.end);
    return { ...unit, elements: (name === "tbl" ? inside.slice(0, 1) : inside).map(({ element }) => element) };
  });
