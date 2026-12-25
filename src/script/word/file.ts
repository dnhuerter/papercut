// The inside of a Word file: a zip of XML files. Reads the parts that the import needs.
import JSZip from "jszip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const STYLES = "word/styles.xml";
const HEADING = /^(heading|title|subtitle|überschrift|titel|untertitel)/i;

export interface WordFile {
  zip: JSZip;
  text: Document;
  styles: Styles;
  theme: Document;
  fonts: Document;
}

export async function openWord(file: ArrayBuffer): Promise<WordFile> {
  const zip = await JSZip.loadAsync(file);
  // other programs may leave it out, but mammoth can't read a table without it
  if (!zip.file(STYLES)) zip.file(STYLES, `<w:styles xmlns:w="${W}"/>`);
  const [text, styles, theme, fonts] = await Promise.all(
    ["document", "styles", "theme/theme1", "fontTable"].map((name) => readXml(zip, `word/${name}.xml`)),
  );
  return { zip, text, styles: new Styles(styles), theme, fonts };
}

/** An empty document if there is no such part. */
export async function readXml(zip: JSZip, path: string) {
  return new DOMParser().parseFromString((await zip.file(path)?.async("text")) ?? "<none/>", "text/xml");
}

export const relationshipsOf = (part: string) => part.replace(/([^/]+)$/, "_rels/$1.rels");

export const all = (from: Document | Element, name: string) => [...from.getElementsByTagNameNS(W, name)];
export const children = (el: Element | undefined, name: string) =>
  [...(el?.children ?? [])].filter((c) => c.localName === name && c.namespaceURI === W);
export const child = (el: Element | undefined, name: string): Element | undefined => children(el, name)[0];
export const value = (el: Element | undefined, name = "val") => el?.getAttributeNS(W, name) || "";
export const relationship = (el: Element) => el.getAttributeNS(RELATIONSHIPS, "id") || "";
export const setValue = (el: Element, text: string, name = "val") => el.setAttributeNS(W, `w:${name}`, text);
export const create = (near: Element, name: string) => near.ownerDocument.createElementNS(W, `w:${name}`);

/** The settings inside an element (`rPr`, `tblPr` …), added if there are none. */
export function settingsOf(el: Element, name: string) {
  const settings = child(el, name) ?? create(el, name);
  el.prepend(settings);
  return settings;
}

export class Styles {
  readonly defaults: Element | undefined; // the text settings that hold for the whole document
  private byId: Map<string, Element>;
  private normal: string;

  constructor(xml: Document) {
    const styles = all(xml, "style");
    this.byId = new Map(styles.map((s) => [value(s, "styleId"), s]));
    this.normal = value(
      styles.find((s) => value(s, "type") === "paragraph" && /^(1|true|on)$/.test(value(s, "default"))),
      "styleId",
    );
    this.defaults = child(child(all(xml, "docDefaults")[0], "rPrDefault"), "rPr");
  }

  /** The style of a paragraph and the ones it builds on. */
  ofParagraph = (settings: Element | undefined) => this.chain(value(child(settings, "pStyle")) || this.normal);
  ofText = (settings: Element | undefined) => this.chain(value(child(settings, "rStyle")));

  private chain(id: string): Element[] {
    const chain: Element[] = [];
    for (let next = id; next; next = value(child(chain.at(-1), "basedOn"))) {
      const style = this.byId.get(next);
      if (!style || chain.includes(style)) break;
      chain.push(style);
    }
    return chain;
  }
}

export const isHeading = (chain: Element[]) => chain.some((style) => HEADING.test(value(child(style, "name"))));

/** The first of these places that has the setting. */
export const first = (places: (Element | undefined)[], name: string) => places.map((p) => child(p, name)).find(Boolean);
