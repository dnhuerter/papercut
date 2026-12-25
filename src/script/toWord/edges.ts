// Headers and footers. The app keeps their lines as HTML, the editor's own parser turns them into text with marks.
import type { Schema } from "@tiptap/pm/model";
import { DOMParser as ScriptParser } from "@tiptap/pm/model";
import { type Edges, type Row, type Running, SIDES } from "../pages/running";
import { type Context, inline, run } from "./inline";
import { Links, type WordParts } from "./parts";
import { el, type Node, val } from "./xml";

type Line = Node[][]; // left, center, right
export interface Edge {
  kind: "header" | "footer";
  type: "default" | "first";
  lines: Line[];
}

export function readEdges(running: Running | undefined, schema: Schema): Edge[] {
  if (!running) return [];
  const both = (edges: Edges, type: Edge["type"]) =>
    (["header", "footer"] as const).map((kind) => ({ kind, type, lines: edges[kind].map((row) => readLine(row, schema)) }));
  const usual = both(running, "default").filter((edge) => edge.lines.length);
  return running.first ? [...usual, ...both(running.first, "first")] : usual; // an empty one on the first page has to be there, too
}

const readLine = (row: Row, schema: Schema): Line => SIDES.map((side) => readHtml(row[side] ?? "", schema));

function readHtml(html: string, schema: Schema): Node[] {
  const { body } = new DOMParser().parseFromString(`<p>${html}</p>`, "text/html");
  return ScriptParser.fromSchema(schema)
    .parse(body, { preserveWhitespace: "full" })
    .toJSON()
    .content.flatMap((block: Node) => block.content ?? []);
}

export const nodesOf = (edges: Edge[]) => edges.flatMap((edge) => edge.lines.flat(2));

/** Adds the parts, and returns what the page settings say about them. */
export function writeEdges(edges: Edge[], parts: WordParts, context: Context) {
  const references = edges.map(({ kind, type, lines }, i) => {
    const links = new Links();
    const settings = el("pPr", {}, val("pStyle", kind === "header" ? "Header" : "Footer"));
    const written = lines.map((line) => el("p", {}, settings, writeLine(line, { ...context, links })));
    parts.add(`${kind}${i + 1}`, kind === "header" ? "w:hdr" : "w:ftr", written.join("") || el("p", {}, settings), kind, links);
    return el(`${kind}Reference`, { type, "r:id": parts.links.add(kind, `${kind}${i + 1}.xml`) });
  });
  return { references: references.join(""), ownFirst: edges.some((edge) => edge.type === "first") };
}

/** The middle and the right side are reached with tabs. */
function writeLine(line: Line, context: Context) {
  const last = line.reduce((found, side, i) => (side.length ? i : found), -1);
  return line
    .slice(0, last + 1)
    .map((side, i) => (i ? run("", el("tab")) : "") + inline(side, context))
    .join("");
}
