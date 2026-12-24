// Colours, alignment and indents from Word. mammoth has no place for them, so every run of text gets a number
// in place of its highlighting, which mammoth turns into a class, and the look with that number is put back.
import JSZip from "jszip";

export interface Look {
  color?: string;
  background?: string;
  align?: string;
  indent?: number; // points
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const ALIGN: Record<string, string> = { center: "center", right: "right", end: "right", both: "justify" };
const HEADING = /^(heading|title|subtitle|überschrift|titel|untertitel)/i; // they look as the app wants
const TWIPS = 20; // per point

/** Numbers the looks in a Word file. */
export async function markLooks(file: ArrayBuffer): Promise<{ file: ArrayBuffer; looks: Look[] }> {
  const zip = await JSZip.loadAsync(file);
  const read = async (path: string) => new DOMParser().parseFromString((await zip.file(path)?.async("text")) ?? "<none/>", "text/xml");
  const [text, styles] = [await read("word/document.xml"), await read("word/styles.xml")];
  const looks: Look[] = [];
  for (const run of all(text, "r")) {
    const look = lookOf(run, styles);
    if (Object.keys(look).length) mark(run, looks.push(look) - 1);
  }
  zip.file("word/document.xml", new XMLSerializer().serializeToString(text));
  return { file: await zip.generateAsync({ type: "arraybuffer" }), looks };
}

/** What mammoth makes of the numbers. */
export const lookStyles = (looks: Look[]) => looks.map((_, i) => `highlight[color='${i}'] => span.look${i}`);

/** Puts the looks back in place of the numbers. */
export function applyLooks(body: HTMLElement, looks: Look[]) {
  for (const [i, look] of looks.entries()) {
    for (const span of body.querySelectorAll<HTMLElement>(`span.look${i}`)) {
      span.style.color = look.color ?? "";
      span.style.backgroundColor = look.background ?? "";
      const paragraph = span.closest<HTMLElement>("p, h1, h2, h3, h4");
      if (look.align) paragraph?.style.setProperty("text-align", look.align);
      if (look.indent) paragraph?.style.setProperty("margin-left", `${look.indent}pt`);
    }
  }
}

// ---------- Word's XML ----------
const all = (from: Document | Element, name: string) => [...from.getElementsByTagNameNS(W, name)];
const child = (el: Element | undefined, name: string) => [...(el?.children ?? [])].find((c) => c.localName === name && c.namespaceURI === W);
const value = (el: Element | undefined, name = "val") => el?.getAttributeNS(W, name) || "";

function mark(run: Element, number: number) {
  const document = run.ownerDocument;
  const settings = child(run, "rPr") ?? document.createElementNS(W, "w:rPr");
  run.prepend(settings);
  child(settings, "highlight")?.remove();
  const highlight = document.createElementNS(W, "w:highlight");
  highlight.setAttributeNS(W, "w:val", String(number));
  settings.append(highlight);
}

function lookOf(run: Element, styles: Document): Look {
  const text = child(run, "rPr");
  const paragraph = child(run.closest("p") ?? undefined, "pPr");
  const inherited = [value(child(text, "rStyle")), value(child(paragraph, "pStyle"))].flatMap((id) => styleChain(id, styles));
  const texts = [text, ...inherited.map((s) => child(s, "rPr"))];
  const paragraphs = [paragraph, ...inherited.map((s) => child(s, "pPr"))];
  const first = (places: (Element | undefined)[], name: string) => places.map((p) => child(p, name)).find(Boolean);
  const isLink = !!run.closest("hyperlink");
  const look: Look = {
    color: isLink ? undefined : textColor(value(first(texts, "color"))),
    background: shade(value(first(texts, "highlight"))) ?? fill(value(first([...texts, ...paragraphs], "shd"), "fill")),
    align: ALIGN[value(first(paragraphs, "jc"))],
    indent: first(paragraphs, "numPr") ? undefined : indent(first(paragraphs, "ind")),
  };
  return Object.fromEntries(Object.entries(look).filter(([, v]) => v));
}

/** A style and the ones it builds on. Headings are left out. */
function styleChain(id: string, styles: Document): Element[] {
  const chain: Element[] = [];
  for (let next = id; next; next = value(child(chain.at(-1), "basedOn"))) {
    const style = all(styles, "style").find((s) => value(s, "styleId") === next);
    if (!style || chain.includes(style)) break;
    if (HEADING.test(value(child(style, "name")))) return [];
    chain.push(style);
  }
  return chain;
}

const hex = (color: string) => (/^[0-9a-f]{6}$/i.test(color) ? `#${color.toLowerCase()}` : undefined);
const textColor = (color: string) => (/^(000000|ffffff)$/i.test(color) ? undefined : hex(color));
const fill = (color: string) => (/^ffffff$/i.test(color) ? undefined : hex(color));
/** Word's names for its markers are CSS colours, apart from this one. */
const shade = (name: string) => (!name || name === "none" ? undefined : name === "darkYellow" ? "olive" : name.toLowerCase());

/** Where the first line starts. */
function indent(el: Element | undefined) {
  const at = (...names: string[]) => Number(names.map((n) => value(el, n)).find(Boolean) ?? 0);
  return Math.max(0, Math.round((at("left", "start") - at("hanging") + at("firstLine")) / TWIPS));
}
