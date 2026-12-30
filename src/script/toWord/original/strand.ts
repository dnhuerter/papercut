// The text of one paragraph in a Word file, letter by letter next to the text the import made of it. So a part of it
// can be replaced while everything around stays: footnotes, fields, tracked changes, and looks the app does not know.
import { all, child, children, create, value } from "../../word/file";
import type { Token } from "./units";

const OBJECT = "\uFFFC";
const SYMBOL = "\uE010"; // a letter from a symbol font: any letter in the script
const NOTE = "\uE011"; // a footnote: [1] in the script
const PICTURE = /^\[Picture(: [^\]]*)?\]/; // stands for one that browsers can't show
const LETTERS: Record<string, string> = {
  tab: "\t",
  noBreakHyphen: "\u2011",
  softHyphen: "\u00AD",
  sym: SYMBOL,
  drawing: OBJECT,
  pict: OBJECT,
  object: OBJECT,
  footnoteReference: NOTE,
  endnoteReference: NOTE,
};
const SILENT = new Set(["pPr", "rPr", "del", "moveFrom", "instrText", "delText", "txbxContent"]);

interface Piece {
  elements: Element[];
  text: string;
  isWhole: boolean; // links, fields and the like are replaced as a whole or not at all
  at: number[]; // for every letter the place in the script; the last one is where the piece ends
}

export class Strand {
  private constructor(
    private paragraph: Element,
    private pieces: Piece[],
    private tokens: Token[],
  ) {}

  /** Null if the text in the file is not the one in the script. */
  static read(paragraph: Element, tokens: Token[]): Strand | null {
    const pieces = piecesOf(paragraph);
    return locate(pieces, tokens) ? new Strand(paragraph, pieces, tokens) : null;
  }

  /** Grows a part so that it does not end inside of a link or field. */
  widen(from: number, to: number): [number, number] {
    for (const piece of this.pieces) {
      if (!piece.isWhole) continue;
      const [start, end] = [piece.at[0], piece.at.at(-1)!];
      if (start < from && from < end) from = start;
      if (start < to && to < end) to = end;
    }
    return [from, to];
  }

  replace(from: number, to: number, content: Element[]) {
    this.cut(from);
    this.cut(to);
    const gone = this.pieces.filter(({ at, text }) => text && at[0] >= from && at.at(-1)! <= to && at[0] < to);
    const next = gone[0] ?? this.pieces.find(({ at, text }) => text && at[0] >= from);
    if (next) next.elements[0].before(...content);
    else this.paragraph.append(...content);
    for (const { elements } of gone) for (const el of elements) el.remove();
  }

  /** Puts something without text of its own before a letter. */
  insert(place: number, content: Element[]) {
    this.cut(place);
    const next = this.pieces.find(({ at, text }) => text && at[0] >= place);
    if (next) next.elements[0].before(...content);
    else this.paragraph.append(...content);
  }

  /** The settings of the closest text with this look. */
  settings(look: string, near: number): Element | undefined {
    let found: { distance: number; run: Element } | undefined;
    for (const { isWhole, text, at, elements } of this.pieces) {
      if (isWhole || !text || this.tokens[at[0]]?.look !== look) continue;
      const distance = at[0] < near ? near - at.at(-1)! : at[0] - near + 0.5;
      if (!found || distance < found.distance) found = { distance, run: elements[0] };
    }
    return found && (child(found.run, "rPr") ?? create(found.run, "rPr"));
  }

  /** Makes two pieces of the one with this place inside. */
  private cut(place: number) {
    const i = this.pieces.findIndex(({ at, isWhole }) => !isWhole && at[0] < place && place < at.at(-1)!);
    if (i < 0) return;
    const { elements, text, at } = this.pieces[i];
    const letter = at.findIndex((n) => n >= place);
    const second = elements[0].cloneNode(true) as Element;
    write(elements[0], text.slice(0, letter));
    write(second, text.slice(letter));
    elements[0].after(second);
    this.pieces.splice(
      i,
      1,
      { elements, text: text.slice(0, letter), isWhole: false, at: [...at.slice(0, letter), place] },
      { elements: [second], text: text.slice(letter), isWhole: false, at: at.slice(letter) },
    );
  }
}

function write(run: Element, words: string) {
  const text = child(run, "t")!;
  text.textContent = words;
  text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
}

// ---------- reading ----------
function piecesOf(paragraph: Element) {
  const pieces: Piece[] = [];
  const parts = [...paragraph.children].filter((el) => el.localName !== "pPr").flatMap((el) => (el.localName === "r" ? single(el) : [el]));
  let depth = 0; // a field goes over several runs, and fields can stand in fields
  for (const el of parts) {
    const piece = { elements: [el], text: textOf(el), isWhole: !(el.localName === "r" && child(el, "t")), at: [] };
    const field = depth ? pieces.at(-1)! : undefined;
    depth += openedFields(el);
    if (field) {
      field.elements.push(el);
      field.text += piece.text;
    } else pieces.push(piece);
  }
  return pieces;
}

const openedFields = (el: Element) => all(el, "fldChar").reduce((sum, mark) => sum + ({ begin: 1, end: -1 }[value(mark, "fldCharType")] ?? 0), 0);

/** A run for every part of its content, all with the same settings. */
function single(run: Element): Element[] {
  const [first, ...others] = [...run.children].filter((el) => el.localName !== "rPr");
  const settings = child(run, "rPr");
  let last = run;
  const more = others.map((content) => {
    const next = run.cloneNode() as Element;
    if (settings) next.append(settings.cloneNode(true));
    next.append(content);
    last.after(next);
    last = next;
    return next;
  });
  return first ? [run, ...more] : [run];
}

function textOf(el: Element): string {
  const name = el.localName;
  if (SILENT.has(name)) return "";
  if (name === "t") return el.textContent ?? "";
  if (name === "br") return /^(page|column)$/.test(value(el, "type")) ? "" : "\n";
  if (name === "AlternateContent")
    return [...el.children]
      .filter((c) => c.localName === "Fallback")
      .map(textOf)
      .join("");
  return LETTERS[name] ?? [...el.children].map(textOf).join("");
}

/** Finds the place of every letter in the script. Spaces can be missing there, HTML has only one in a row. */
function locate(pieces: Piece[], tokens: Token[]) {
  const script = tokens.map((t) => t.ch).join("");
  let place = 0;
  for (const piece of pieces) {
    piece.at = [];
    for (const letter of piece.text.split("")) {
      piece.at.push(place);
      const length = match(letter, script.slice(place, place + 200));
      if (length === null) return false;
      place += length;
    }
    piece.at.push(place);
  }
  return place === script.length;
}

/** How many letters of the script this one stands for, null if the two don't fit. */
function match(letter: string, script: string): number | null {
  if (letter === OBJECT) return script[0] === OBJECT ? 1 : (PICTURE.exec(script)?.[0].length ?? 0);
  if (letter === NOTE) return /^\[\d+\]/.exec(script)?.[0].length ?? null;
  if (letter === script[0] || (letter === SYMBOL && script)) return 1;
  return /[ \t\n\r]/.test(letter) ? 0 : null;
}

/** All that is left of a paragraph for new text: its settings. */
export function clear(paragraph: Element) {
  for (const el of [...paragraph.children]) if (el !== children(paragraph, "pPr")[0]) el.remove();
}
