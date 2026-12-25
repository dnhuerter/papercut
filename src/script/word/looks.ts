// Fonts, colours, alignment and indents from Word. mammoth has no place for them, so every run of text gets a number
// in place of its highlighting, which mammoth turns into a class, and the look with that number is put back.
import { all, child, create, first, isHeading, settingsOf, setValue, value, type WordFile } from "./file";
import { fontOf, sizeOf } from "./fonts";

export interface Look {
  color?: string;
  background?: string;
  font?: string;
  size?: number; // points
  align?: string;
  indent?: number; // points
}

const ALIGN: Record<string, string> = { center: "center", right: "right", end: "right", both: "justify" };
const TWIPS = 20; // per point

/** Numbers the looks in a part of a Word file. The same look has the same number. */
export function markLooks(part: Document, word: WordFile): Look[] {
  const looks = new Map<string, { number: number; look: Look }>();
  for (const run of all(part, "r")) {
    const look = lookOf(run, word);
    const key = JSON.stringify(look);
    if (key === "{}") continue;
    if (!looks.has(key)) looks.set(key, { number: looks.size, look });
    mark(run, looks.get(key)!.number);
  }
  return [...looks.values()].map(({ look }) => look);
}

/** What mammoth makes of the numbers. */
export const lookStyles = (looks: Look[]) => looks.map((_, i) => `highlight[color='${i}'] => span.look${i}`);

/** Puts the looks back in place of the numbers. */
export function applyLooks(body: HTMLElement, looks: Look[]) {
  for (const [i, look] of looks.entries()) {
    for (const span of body.querySelectorAll<HTMLElement>(`span.look${i}`)) {
      span.style.color = look.color ?? "";
      span.style.backgroundColor = look.background ?? "";
      span.style.fontFamily = look.font ?? "";
      span.style.fontSize = look.size ? `${look.size}pt` : "";
      const paragraph = span.closest<HTMLElement>("p, h1, h2, h3, h4");
      if (look.align) paragraph?.style.setProperty("text-align", look.align);
      if (look.indent) paragraph?.style.setProperty("margin-left", `${look.indent}pt`);
    }
  }
}

function mark(run: Element, number: number) {
  const settings = settingsOf(run, "rPr");
  child(settings, "highlight")?.remove();
  const highlight = create(run, "highlight");
  setValue(highlight, String(number));
  settings.append(highlight);
}

function lookOf(run: Element, word: WordFile): Look {
  const text = child(run, "rPr");
  const paragraph = child(run.closest("p") ?? undefined, "pPr");
  const chains = [word.styles.ofText(text), word.styles.ofParagraph(paragraph)];
  const inherited = chains.filter((chain) => !isHeading(chain)).flat(); // headings keep the app's colours and place
  const texts = [text, ...inherited.map((s) => child(s, "rPr"))];
  const paragraphs = [paragraph, ...inherited.map((s) => child(s, "pPr"))];
  const fonts = [text, ...chains.flat().map((s) => child(s, "rPr")), word.styles.defaults];
  const isLink = !!run.closest("hyperlink");
  const look: Look = {
    color: isLink ? undefined : textColor(value(first(texts, "color"))),
    background: shade(value(first(texts, "highlight"))) ?? fill(value(first([...texts, ...paragraphs], "shd"), "fill")),
    font: fontOf(fonts, word),
    size: sizeOf(fonts),
    align: ALIGN[value(first(paragraphs, "jc"))],
    indent: first(paragraphs, "numPr") ? undefined : indent(first(paragraphs, "ind")),
  };
  return Object.fromEntries(Object.entries(look).filter(([, v]) => v));
}

const hex = (color: string) => (/^[0-9a-f]{6}$/i.test(color) ? `#${color.toLowerCase()}` : undefined);
const textColor = (color: string) => (/^(000000|ffffff)$/i.test(color) ? undefined : hex(color));
export const fill = (color: string) => (/^ffffff$/i.test(color) ? undefined : hex(color));
/** Word's names for its markers are CSS colours, apart from this one. */
const shade = (name: string) => (!name || name === "none" ? undefined : name === "darkYellow" ? "olive" : name.toLowerCase());

/** Where the first line starts. */
function indent(el: Element | undefined) {
  const at = (...names: string[]) => Number(names.map((n) => value(el, n)).find(Boolean) ?? 0);
  return Math.max(0, Math.round((at("left", "start") - at("hanging") + at("firstLine")) / TWIPS));
}
