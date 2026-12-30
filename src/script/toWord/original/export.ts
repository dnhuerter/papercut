// A new document from the Word file a script was imported from. Only what changed is written, everything else is taken over:
// also what the app does not show, such as footnotes, tracked changes, sections and the settings of the page.
import type { Schema } from "@tiptap/pm/model";
import JSZip from "jszip";
import { all, child, openWord } from "../../word/file";
import { Comments } from "../comments";
import type { Context } from "../inline";
import { mainFont } from "../looks";
import { addPictures, Links } from "../parts";
import { type Node, walk } from "../xml";
import { readBaseline } from "./baseline";
import { Merge } from "./merge";
import { highest, Package } from "./package";
import { unitsOf } from "./units";
import { Writer } from "./writer";

const ANY = { name: "", size: 0 }; // so that every look is written that the paragraph does not have already

/** The changed file, or null if nothing was changed. `title` is empty for a script without one. */
export async function intoOriginal(file: File, context: Pick<Context, "clipWord" | "describe">, script: Script): Promise<JSZip | null> {
  const { title, doc, schema, comments } = script;
  const pack = await Package.read(await openWord(await file.arrayBuffer()), mainFont(doc));
  const before = await readBaseline(file, pack.text, schema);
  const notes = new Comments(doc, comments, highest(all(pack.comments, "comment"), "id") + 1);
  const pictures = new JSZip(); // only those that are used go into the file
  const writer = new Writer(
    {
      ...context,
      font: ANY,
      links: new Links("rIdPapercut"),
      pictures: await addPictures(walk(doc), pictures, "papercut"),
      comments: notes,
    },
    pack,
  );
  if (before.titleIn && title && title !== before.title) writer.changeTitle(before.titleIn, before.title, title);
  const body = child(pack.text.documentElement, "body")!;
  new Merge(writer, pack, before.places).into(body, before.blocks, unitsOf(schema.nodeFromJSON(doc)));
  return writer.changed ? pack.finish(writer.blocks.lists, notes, writer.context.links, pictures) : null;
}

export interface Script {
  title: string;
  doc: Node;
  schema: Schema;
  comments: ConstructorParameters<typeof Comments>[1];
}
