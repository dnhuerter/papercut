// What stands in a line: text, links, pictures, page numbers, and clips in the middle of a sentence.
import { PAGE, PAGES } from "../pages/running";
import { type ClipText, quoted } from "./clips";
import type { Comments } from "./comments";
import { type Font, textSettings } from "./looks";
import type { Links, Picture } from "./parts";
import { CLIP } from "./styles";
import { el, type Node, text, val } from "./xml";

/** What the text needs to know about the document it is in. */
export interface Context {
  font: Font;
  links: Links;
  pictures: Map<string, Picture>;
  comments: Comments;
  clipWord: string;
  describe: (clip: Node) => ClipText;
}

const FIELDS: Record<string, string> = { [PAGE]: "PAGE", [PAGES]: "NUMPAGES" };
const SPECIAL = /([\t\n\uE000\uE001])/;
const EMU = 9525; // per px
const WIDEST = 602; // px between the margins

export const inline = (content: Node[], context: Context, inHeading = false) =>
  content.map((node) => context.comments.around(node, piece(node, context, inHeading))).join("");

function piece(node: Node, context: Context, inHeading: boolean) {
  const settings = textSettings(node, context.font, inHeading);
  switch (node.type) {
    case "text":
      return linked(node, runs(node.text!, settings), context);
    case "hardBreak":
      return run(settings, el("br"));
    case "image":
      return linked(node, picture(node, context), context);
    case "clip":
      return clip(node, context);
    default:
      return "";
  }
}

export const run = (settings: string, ...content: string[]) => el("r", {}, settings, ...content);
const words = (s: string) => `<w:t xml:space="preserve">${text(s)}</w:t>`;

/** Tabs, line breaks and page numbers have elements of their own. */
export function runs(s: string, settings = "") {
  return s
    .split(SPECIAL)
    .filter(Boolean)
    .map((part) => {
      if (part === "\t") return run(settings, el("tab"));
      if (part === "\n") return run(settings, el("br"));
      return FIELDS[part] ? field(FIELDS[part], settings) : run(settings, words(part));
    })
    .join("");
}

const field = (code: string, settings: string) =>
  run(settings, el("fldChar", { fldCharType: "begin" })) +
  run(settings, `<w:instrText xml:space="preserve"> ${code} </w:instrText>`) +
  run(settings, el("fldChar", { fldCharType: "separate" })) +
  run(settings, words("1")) +
  run(settings, el("fldChar", { fldCharType: "end" }));

/** Links inside of the document, such as those of imported footnotes, stay text: their targets are not kept. */
function linked(node: Node, xml: string, { links }: Context) {
  const href: string | undefined = node.marks?.find((m) => m.type === "link")?.attrs?.href;
  return href && /^(https?|mailto):/i.test(href) ? el("hyperlink", { "r:id": links.add("hyperlink", href, true) }, xml) : xml;
}

let drawings = 0; // every drawing needs its own number

function picture({ attrs }: Node, { pictures, links }: Context) {
  const file = pictures.get(attrs!.src);
  if (!file) return attrs!.alt ? runs(`[${attrs!.alt}]`) : "";
  const width = Number(attrs!.width) || file.width;
  const height = Number(attrs!.height) || (file.height * width) / file.width;
  const scale = Math.min(1, WIDEST / width);
  const [cx, cy] = [width, height].map((px) => Math.max(1, Math.round(px * scale * EMU)));
  const id = ++drawings;
  const about = `id="${id}" name="Picture ${id}" descr="${text(attrs!.alt ?? "")}"`;
  return run(
    "",
    el(
      "drawing",
      {},
      `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr ${about}/>` +
        `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>` +
        `<pic:nvPicPr><pic:cNvPr ${about}/><pic:cNvPicPr/></pic:nvPicPr>` +
        `<pic:blipFill><a:blip r:embed="${links.add("image", file.path)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
        "</pic:pic></a:graphicData></a:graphic></wp:inline>",
    ),
  );
}

/** In the middle of a sentence: O-Ton Jonas: „…“ (Interview.wav, 00:01:12 – 00:01:20) */
function clip(node: Node, { describe, clipWord }: Context) {
  const { label, lines, source } = describe(node);
  const look = (more = "") => el("rPr", {}, val("rStyle", CLIP.inline), more);
  const said = lines.length ? ` ${quoted(lines.join(" "), clipWord)}` : "";
  return runs(label, look(el("b"))) + runs(`${said} (${source})`, look());
}
