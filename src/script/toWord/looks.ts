// The look of a piece of text in Word's words: fonts, sizes, colours.
import { el, type Node, val, walk } from "./xml";

export interface Font {
  name: string;
  size: number; // points
}
export const APP_FONT: Font = { name: "Arial", size: 12 }; // the app's own font is on few other computers

/** Word's markers, by the CSS name that the import gives them. */
const MARKERS = new Map(
  "black blue cyan green magenta red yellow white darkBlue darkCyan darkGreen darkMagenta darkRed darkGray lightGray"
    .split(" ")
    .map((name) => [name.toLowerCase(), name]),
).set("olive", "darkYellow");
const FAMILIES: Record<string, string> = { serif: "roman", monospace: "modern" };

type TextStyle = { color?: string; backgroundColor?: string; fontFamily?: string; fontSize?: string };
const styleOf = (node: Node) => (node.marks?.find((m) => m.type === "textStyle")?.attrs ?? {}) as TextStyle;

/** Links inside of the document, such as those of imported footnotes, stay text: their targets are not kept. */
export function webAddress(node: Node): string | undefined {
  const href = node.marks?.find((m) => m.type === "link")?.attrs?.href;
  return /^(https?|mailto):/i.test(href ?? "") ? href : undefined;
}

/** `"Courier New", monospace` is Courier New. */
const fontName = (css: string | null | undefined) => css?.split(",")[0].replace(/["']/g, "").trim() || undefined;

function points(css: string | null | undefined) {
  const [, size, unit] = /^([\d.]+)(pt|px)$/.exec(css ?? "") ?? [];
  return size ? Number(size) * (unit === "px" ? 0.75 : 1) : undefined;
}

/** The settings of a piece of text. What is the same as in the whole document is left out. The order is Word's. */
export function textSettings(node: Node, base: Font, inHeading = false) {
  const has = (type: string) => !!node.marks?.some((m) => m.type === type);
  const isLink = !!webAddress(node);
  const { color, backgroundColor, fontFamily, fontSize } = styleOf(node);
  const [font, size] = [fontName(fontFamily), points(fontSize)];
  const settings = [
    isLink ? val("rStyle", "Hyperlink") : "",
    font && font !== base.name ? fonts(font) : "",
    has("bold") ? el("b") : "",
    has("italic") ? el("i") : "",
    has("strike") ? el("strike") : "",
    val("color", hex(color)),
    size && (inHeading || size !== base.size) ? sizes(size) : "",
    background(backgroundColor),
    has("underline") && !isLink ? val("u", "single") : "",
    shading(backgroundColor),
  ].join("");
  return settings && el("rPr", {}, settings);
}

export const fonts = (name: string) => el("rFonts", { ascii: name, hAnsi: name, cs: name, eastAsia: name });
export const sizes = (size: number) => val("sz", Math.round(size * 2)) + val("szCs", Math.round(size * 2));

const background = (css: string | undefined) => val("highlight", MARKERS.get(css ?? ""));
const shading = (css: string | undefined) => (MARKERS.has(css ?? "") ? "" : fill(css));

export function fill(css: string | null | undefined) {
  const color = hex(css);
  return color ? el("shd", { val: "clear", color: "auto", fill: color }) : "";
}

/** Any CSS colour as Word writes it. The browser knows them all. */
function hex(css: string | null | undefined) {
  if (!css) return undefined;
  const context = document.createElement("canvas").getContext("2d")!;
  context.fillStyle = css;
  const color = String(context.fillStyle);
  return /^#[0-9a-f]{6}$/.test(color) ? color.slice(1).toUpperCase() : undefined;
}

/** The font and size that most of the text has: they hold for the whole document. */
export function mainFont(doc: Node): Font {
  const letters = new Map<string, number>();
  const count = (key: string, node: Node) => letters.set(key, (letters.get(key) ?? 0) + (node.text?.length ?? 0));
  for (const block of walk(doc)) {
    if (block.type !== "paragraph") continue;
    for (const node of block.content ?? []) {
      const { fontFamily, fontSize } = styleOf(node);
      if (node.type === "text") count(JSON.stringify([fontName(fontFamily) ?? APP_FONT.name, points(fontSize) ?? APP_FONT.size]), node);
    }
  }
  const [most] = [...letters].sort((a, b) => b[1] - a[1]);
  if (!most) return APP_FONT;
  const [name, size] = JSON.parse(most[0]);
  return { name, size };
}

/** Which kind of font each one is, so that a computer without it takes a similar one. */
export function fontTable(looks: string[]) {
  const used = new Map([[APP_FONT.name, "swiss"]]);
  for (const css of looks) {
    const name = fontName(css);
    if (name) used.set(name, FAMILIES[css.split(",").at(-1)!.trim()] ?? "swiss");
  }
  return [...used].map(([name, family]) => el("font", { name }, val("family", family))).join("");
}

export const fontFamilies = (nodes: Iterable<Node>) => [...nodes].flatMap((n) => styleOf(n).fontFamily ?? []);
