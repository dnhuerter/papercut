// What a Word file is made of besides its text: pictures, links and the list of all parts.
import type JSZip from "jszip";
import { type Node, text } from "./xml";

const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
export const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml";
export const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export const TYPES = `${PACKAGE}/content-types`;
export const COMMENT_STATES = "http://schemas.microsoft.com/office/2011/relationships/commentsExtended";
export const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  `xmlns:r="${OFFICE}"`,
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"',
  'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"',
  'mc:Ignorable="w14 w15"',
].join(" ");

/** What one part of the file points to: pictures, web addresses, other parts. */
export class Links {
  private all: string[] = [];
  readonly targets: string[] = [];

  /** Links that are added to those of another file need numbers that are free there. */
  constructor(private prefix = "rId") {}

  add(type: string, target: string, external = false) {
    const link = `Type="${type.includes(":") ? type : `${OFFICE}/${type}`}" Target="${text(target)}"${external ? ' TargetMode="External"' : ""}`;
    const at = this.all.indexOf(link);
    if (at < 0) this.targets.push(target);
    return `${this.prefix}${at < 0 ? this.all.push(link) : at + 1}`;
  }

  get elements() {
    return this.all.map((link, i) => `<Relationship Id="${this.prefix}${i + 1}" ${link}/>`).join("");
  }

  get xml() {
    return `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${this.elements}</Relationships>`;
  }
}

export class WordParts {
  readonly links = new Links(); // of the document itself
  private types: string[] = [];

  constructor(private zip: JSZip) {}

  /** `root` is the name of the outermost element. Parts in word/ are linked to the document, `type` says as what. */
  add(name: string, root: string, content: string, type: string, links?: Links) {
    this.zip.file(`word/${name}.xml`, `${HEAD}<${root} ${NAMESPACES}>${content}</${root}>`);
    if (links) this.zip.file(`word/_rels/${name}.xml.rels`, links.xml);
    this.types.push(`<Override PartName="/word/${name}.xml" ContentType="${WORD}.${type}+xml"/>`);
  }

  finish(title: string) {
    const root = new Links();
    root.add("officeDocument", "word/document.xml");
    root.add(`${PACKAGE}/relationships/metadata/core-properties`, "docProps/core.xml");
    this.zip.file("_rels/.rels", root.xml);
    this.zip.file(
      "docProps/core.xml",
      `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${text(title)}</dc:title></cp:coreProperties>`,
    );
    const defaults = {
      rels: `application/vnd.openxmlformats-package.relationships+xml`,
      xml: "application/xml",
      png: "image/png",
      jpeg: "image/jpeg",
      gif: "image/gif",
    };
    const known = Object.entries(defaults).map(([extension, type]) => `<Default Extension="${extension}" ContentType="${type}"/>`);
    const core = '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>';
    this.zip.file("[Content_Types].xml", `${HEAD}<Types xmlns="${TYPES}">${known.join("")}${core}${this.types.join("")}</Types>`);
  }
}

// ---------- pictures ----------
export interface Picture {
  path: string; // inside word/
  width: number; // px
  height: number;
}

/** Puts every picture into the file once. One that cannot be read is left out. */
export async function addPictures(nodes: Iterable<Node>, zip: JSZip, name = "image") {
  const pictures = new Map<string, Picture>();
  for (const { type, attrs } of nodes) {
    if (type !== "image" || pictures.has(attrs!.src)) continue;
    const image = await load(attrs!.src);
    if (!image) continue;
    const src = /^data:image\/(png|jpeg|gif);base64,/.test(attrs!.src) ? attrs!.src : asPng(image); // others are unknown to older versions of Word
    const [, extension, data] = /^data:image\/(\w+);base64,(.*)$/s.exec(src)!;
    const path = `media/${name}${pictures.size + 1}.${extension}`;
    zip.file(`word/${path}`, data, { base64: true });
    pictures.set(attrs!.src, { path, width: image.naturalWidth, height: image.naturalHeight });
  }
  return pictures;
}

async function load(src: string) {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

function asPng(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.naturalWidth || 1, image.naturalHeight || 1];
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return canvas.toDataURL("image/png");
}
