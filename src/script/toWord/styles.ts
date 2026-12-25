// The styles that the exported document uses. They have Word's own names where there is one, so they show up in its
// menu, and changing one there changes every place that uses it.
import { type Font, fonts, sizes } from "./looks";
import { el, val } from "./xml";

export const HEADINGS = ["Title", "Heading1", "Heading2", "Heading3"]; // by level, as in the app
export const CLIP = { label: "ClipLabel", text: "ClipText", source: "ClipSource", inline: "ClipInline" };

const ACCENT = "BE2616"; // as in style/base.css
const GREY = "5A5A5F";
const TINT = "F4F2F1";
const MOST_LEVELS = 9;
const LEVEL_INDENT = 360; // twips

interface Look {
  paragraph?: string;
  text?: string;
  next?: string;
  type?: "paragraph" | "character";
}

const spacing = (before: number, after: number) => el("spacing", { before, after });
const bold = el("b");

export function styles(font: Font) {
  const defaults = el(
    "docDefaults",
    {},
    el("rPrDefault", {}, el("rPr", {}, fonts(font.name), sizes(font.size))),
    el("pPrDefault", {}, el("pPr", {}, el("spacing", { after: 160, line: 312, lineRule: "auto" }))),
  );
  const small = sizes(Math.max(8, font.size - 3));
  return [
    defaults,
    el("style", { type: "paragraph", default: 1, styleId: "Normal" }, val("name", "Normal"), el("qFormat")),
    heading("Title", "Title", 0, 26, el("b")),
    heading("Heading1", "heading 1", 0, 20, bold),
    heading("Heading2", "heading 2", 1, 14, bold),
    heading("Heading3", "heading 3", 2, 11, bold + val("color", GREY)),
    style("ListParagraph", "List Paragraph", { paragraph: el("contextualSpacing") }),
    style("Quote", "Quote", { paragraph: el("pBdr", {}, bar("D1D1D6", 12)) + el("ind", { left: 360 }), text: val("color", GREY) }),
    style("Hyperlink", "Hyperlink", { type: "character", text: val("color", "0563C1") + val("u", "single") }),
    style("Header", "header", { paragraph: STOPS + spacing(0, 0), text: small }),
    style("Footer", "footer", { paragraph: STOPS + spacing(0, 0), text: small }),
    style("CommentText", "annotation text", { text: sizes(10) }),
    style("CommentReference", "annotation reference", { type: "character", text: sizes(8) }),
    ...clipStyles(small),
  ].join("");
}

function heading(id: string, name: string, outline: number, size: number, look: string) {
  const level = id === "Title" ? "" : val("outlineLvl", outline);
  const space = id === "Title" ? spacing(0, 300) : spacing(320, 100);
  return style(id, name, { paragraph: el("keepNext") + el("keepLines") + space + level, text: look + sizes(size), next: "Normal" });
}

function style(id: string, name: string, { paragraph, text, next, type = "paragraph" }: Look) {
  return el(
    "style",
    { type, styleId: id, customStyle: name.startsWith("Clip") ? 1 : undefined },
    val("name", name),
    type === "paragraph" ? val("basedOn", "Normal") : "",
    val("next", next),
    el("qFormat"),
    paragraph ? el("pPr", {}, paragraph) : "",
    text ? el("rPr", {}, text) : "",
  );
}

// ---------- clips ----------
const bar = (color: string, space: number) => el("left", { val: "single", sz: 18, space, color });
const tint = el("shd", { val: "clear", color: "auto", fill: TINT });

/**
 * A clip is a tinted block with a bar on its left: who, what, and from where. Word draws paragraphs with the same
 * borders and indents as one block. The lines above and below have the colour of the block, so they are its padding.
 */
function clipStyles(small: string) {
  const padding = (side: string) => el(side, { val: "single", sz: 4, space: 5, color: TINT });
  const box = el("pBdr", {}, padding("top"), bar(ACCENT, 10), padding("bottom")) + tint;
  const block = (before: number, after: number) => box + spacing(before, after) + el("ind", { left: 260, right: 120 });
  return [
    style(CLIP.label, "Clip Label", { paragraph: el("keepNext") + block(200, 0), text: bold + val("color", ACCENT) + small, next: CLIP.text }),
    style(CLIP.text, "Clip Text", { paragraph: block(0, 0) }),
    style(CLIP.source, "Clip Source", { paragraph: block(0, 280), text: val("color", GREY) + small, next: "Normal" }),
    style(CLIP.inline, "Clip Inline", { type: "character", text: tint }),
  ];
}

// ---------- places on a line and in lists ----------
/** The middle and the right side of a header, for text that is as wide as in the app. */
const STOPS = el("tabs", {}, el("tab", { val: "center", pos: 4515 }), el("tab", { val: "right", pos: 9030 }));

export interface List {
  ordered: boolean;
  start: number;
}
export const listIndent = (level: number) => ({ left: LEVEL_INDENT * (level + 1), hanging: LEVEL_INDENT });

/** Every list of the script has a numbering of its own, so each one starts where it should. */
export function numbering(lists: List[]) {
  const levels = (ordered: boolean) =>
    Array.from({ length: MOST_LEVELS }, (_, i) =>
      el(
        "lvl",
        { ilvl: i },
        val("start", 1),
        val("numFmt", ordered ? "decimal" : "bullet"),
        val("lvlText", ordered ? `%${i + 1}.` : ["•", "◦", "▪"][i % 3]),
        val("lvlJc", "left"),
        el("pPr", {}, el("ind", listIndent(i))),
      ),
    ).join("");
  const kinds = [false, true].map((ordered, id) => el("abstractNum", { abstractNumId: id }, val("multiLevelType", "multilevel"), levels(ordered)));
  const numbers = lists.map(({ ordered, start }, i) => {
    const starts = Array.from({ length: MOST_LEVELS }, (_, ilvl) => el("lvlOverride", { ilvl }, val("startOverride", start))).join("");
    return el("num", { numId: i + 1 }, val("abstractNumId", ordered ? 1 : 0), ordered ? starts : "");
  });
  return [...kinds, ...numbers].join("");
}
