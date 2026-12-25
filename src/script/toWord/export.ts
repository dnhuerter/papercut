// The open script as a Word document. Every part has its own file here; this one puts them together.
import type { Schema } from "@tiptap/pm/model";
import JSZip from "jszip";
import { wordsNear } from "../../audio/recordings";
import type { Script } from "../../store";
import type { ClipAttrs } from "../clip/model";
import { Blocks, paragraph } from "./blocks";
import { clipWord, describeClip } from "./clips";
import { Comments } from "./comments";
import { nodesOf, readEdges, writeEdges } from "./edges";
import { type Context, runs } from "./inline";
import { fontFamilies, fontTable, mainFont } from "./looks";
import { addPictures, WordParts } from "./parts";
import { numbering, styles } from "./styles";
import { el, type Node, walk } from "./xml";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const COMMENT_STATES = "http://schemas.microsoft.com/office/2011/relationships/commentsExtended";

/** `title` is empty for a script without one. */
export async function toWord({ comments, running }: Script, title: string, doc: Node, schema: Schema): Promise<Blob> {
  const zip = new JSZip();
  const parts = new WordParts(zip);
  const edges = readEdges(running, schema);
  const nodes = [...walk(doc), ...nodesOf(edges)];
  const word = clipWord(nodes.map((n) => n.text ?? n.attrs?.text ?? "").join(" "));
  const context: Context = {
    font: mainFont(doc),
    links: parts.links,
    pictures: await addPictures(nodes, zip),
    comments: new Comments(doc, comments),
    clipWord: word,
    describe: ({ attrs }) => describeClip(attrs as ClipAttrs, wordsNear(attrs as ClipAttrs), word),
  };
  const blocks = new Blocks(context);
  const heading = title ? paragraph({ style: "Title", place: { left: 0 } }, runs(title)) : "";
  const body = heading + blocks.write(doc.content ?? []);
  const { references, ownFirst } = writeEdges(edges, parts, context);
  parts.add("document", "w:document", el("body", {}, body, pageSettings(references, ownFirst)), "document.main");
  addLists(parts, context, blocks, fontTable(fontFamilies(nodes)));
  zip.file("word/_rels/document.xml.rels", parts.links.xml);
  parts.finish(title);
  for (const { name, dir } of Object.values(zip.files)) if (dir) delete zip.files[name]; // some online services refuse files with folders
  return zip.generateAsync({ type: "blob", mimeType: DOCX, compression: "DEFLATE" });
}

/** Everything the text refers to. */
function addLists(parts: WordParts, { font, comments }: Context, { lists }: Blocks, fonts: string) {
  const add = (name: string, root: string, content: string, link = name) => {
    parts.add(name, root, content, name);
    parts.links.add(link, `${name}.xml`);
  };
  add("styles", "w:styles", styles(font));
  add("numbering", "w:numbering", numbering(lists));
  add("fontTable", "w:fonts", fonts);
  if (!comments.used.length) return;
  add("comments", "w:comments", comments.xml);
  add("commentsExtended", "w15:commentsEx", comments.states, COMMENT_STATES);
}

/** A4 with the margins of the app, see PAPER in pages/model.ts. In twips. */
const pageSettings = (references: string, ownFirst: boolean) =>
  el(
    "sectPr",
    {},
    references,
    el("pgSz", { w: 11906, h: 16838 }),
    el("pgMar", { top: 1320, right: 1440, bottom: 1440, left: 1440, header: 600, footer: 600, gutter: 0 }),
    ownFirst ? el("titlePg") : "",
  );
