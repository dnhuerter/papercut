// The parts of the original file next to its text: styles, numbering, comments, links and pictures. What the app writes
// is added to them under names that are still free, nothing in them is replaced.
import type JSZip from "jszip";
import { all, child, readXml, relationshipsOf, setValue, value, type WordFile } from "../../word/file";
import type { Comments } from "../comments";
import type { Font } from "../looks";
import { COMMENT_STATES, HEAD, type Links, NAMESPACES, TYPES, WORD } from "../parts";
import { type List, numbering, styles as ownStyles } from "../styles";

const RELATIONSHIPS = relationshipsOf("word/document.xml");
const CONTENT_TYPES = "[Content_Types].xml";

export class Package {
  private written = new Map<string, Document>(); // parts that changed
  private styleIds = new Map<string, string>(); // the app's name for a style, and the one in this file
  private ownStyles: Map<string, Element>;

  private constructor(
    private zip: JSZip,
    readonly text: Document,
    private styles: Document,
    private numbering: Document,
    readonly comments: Document,
    font: Font,
  ) {
    this.ownStyles = new Map([...parse(ownStyles(font)).children].map((s) => [value(s, "styleId"), s]));
  }

  static async read({ zip, text }: WordFile, font: Font) {
    const [styles, numbers, comments] = await Promise.all(["styles", "numbering", "comments"].map((name) => readXml(zip, `word/${name}.xml`)));
    return new Package(zip, text, styles, numbers, comments, font);
  }

  /** What the app has written, as elements of this file. */
  elements(xml: string): Element[] {
    const root = parse(xml);
    for (const el of [...all(root, "pStyle"), ...all(root, "rStyle")]) setValue(el, this.style(value(el)));
    for (const el of all(root, "numId")) setValue(el, String(Number(value(el)) + this.lastNumber));
    return [...root.children].map((el) => this.text.importNode(el, true));
  }

  /** A style of this file with the same name, or the app's own one, added to the file. */
  style(id: string): string {
    const known = this.styleIds.get(id);
    if (known) return known;
    const own = this.ownStyles.get(id);
    const name = value(child(own, "name")).toLowerCase();
    const found = all(this.styles, "style").find((s) => (id === "Normal" ? isDefault(s) : value(child(s, "name")).toLowerCase() === name));
    this.styleIds.set(id, found ? value(found, "styleId") : id);
    if (!found && own) this.addStyle(own);
    return this.styleIds.get(id)!;
  }

  private addStyle(own: Element) {
    const style = this.styles.importNode(own, true);
    this.styles.documentElement.append(style);
    for (const name of ["basedOn", "next"]) {
      const other = child(style, name);
      if (other) setValue(other, this.style(value(other)));
    }
    this.written.set("word/styles.xml", this.styles);
  }

  private get lastNumber() {
    return highest(all(this.numbering, "num"), "numId");
  }

  // ---------- at the end ----------
  async finish(lists: List[], comments: Comments, links: Links, pictures: JSZip) {
    const relations = await readXml(this.zip, RELATIONSHIPS);
    const types = await readXml(this.zip, CONTENT_TYPES);
    const add = async (name: string, root: string, content: string, link = name) => {
      const path = `word/${name}.xml`;
      if (this.zip.file(path)) return this.extend(path, content);
      this.zip.file(path, `${HEAD}<${root} ${NAMESPACES}>${content}</${root}>`);
      links.add(link, `${name}.xml`);
      append(types, `<Override PartName="/${path}" ContentType="${WORD}.${name}+xml"/>`, TYPES);
    };
    if (lists.length && all(this.numbering, "numbering").length) this.addLists(lists);
    else if (lists.length) await add("numbering", "w:numbering", numbering(lists));
    if (comments.used.length) {
      await add("comments", "w:comments", comments.xml);
      await add("commentsExtended", "w15:commentsEx", comments.states, COMMENT_STATES);
    }
    for (const path of links.targets.filter((target) => pictures.file(`word/${target}`))) {
      this.zip.file(`word/${path}`, await pictures.file(`word/${path}`)!.async("uint8array"));
      addType(types, path.split(".").pop()!);
    }
    append(relations, links.elements, relations.documentElement.namespaceURI!);
    this.written.set("word/document.xml", this.text);
    this.written.set(RELATIONSHIPS, relations);
    this.written.set(CONTENT_TYPES, types);
    for (const [path, xml] of this.written) this.zip.file(path, serialize(xml));
    return this.zip;
  }

  private addLists(lists: List[]) {
    const own = parse(numbering(lists));
    const kinds = highest(all(this.numbering, "abstractNum"), "abstractNumId") + 1;
    const numbers = this.lastNumber;
    for (const el of all(own, "abstractNum")) shift(el, "abstractNumId", kinds);
    for (const el of all(own, "num")) {
      shift(el, "numId", numbers);
      shift(child(el, "abstractNumId")!, "val", kinds);
    }
    const root = this.numbering.documentElement;
    const last = (name: string) => all(this.numbering, name).at(-1);
    const bring = (name: string) => all(own, name).map((el) => this.numbering.importNode(el, true));
    const before = all(this.numbering, "num")[0] ?? null;
    for (const el of bring("abstractNum")) root.insertBefore(el, before); // Word wants all kinds before the numbers
    const end = last("num")?.nextSibling ?? null;
    for (const el of bring("num")) root.insertBefore(el, end);
    this.written.set("word/numbering.xml", this.numbering);
  }

  private async extend(path: string, content: string) {
    const part = await readXml(this.zip, path);
    append(part, content);
    this.written.set(path, part);
  }
}

const isDefault = (style: Element) => value(style, "type") === "paragraph" && /^(1|true|on)$/.test(value(style, "default"));
export const highest = (elements: Element[], name: string) => Math.max(0, ...elements.map((el) => Number(value(el, name)) || 0));
const shift = (el: Element, name: string, by: number) => setValue(el, String(Number(value(el, name)) + by), name);

function parse(xml: string, namespace = "") {
  const root = `<w:body ${NAMESPACES}${namespace && ` xmlns="${namespace}"`}>${xml}</w:body>`;
  return new DOMParser().parseFromString(root, "text/xml").documentElement;
}

function append(part: Document, xml: string, namespace?: string) {
  for (const el of parse(xml, namespace).children) part.documentElement.append(part.importNode(el, true));
}

function addType(types: Document, extension: string) {
  const known = [...types.documentElement.children].some((el) => el.getAttribute("Extension")?.toLowerCase() === extension);
  if (known) return;
  const el = types.createElementNS(TYPES, "Default");
  el.setAttribute("Extension", extension);
  el.setAttribute("ContentType", `image/${extension}`);
  types.documentElement.prepend(el);
}

function serialize(xml: Document) {
  const text = new XMLSerializer().serializeToString(xml);
  return text.startsWith("<?xml") ? text : HEAD + text;
}
