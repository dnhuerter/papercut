// The settings of a paragraph in Word: takes over what changed in the app and leaves the rest.
import { all, child, create, setValue } from "../../word/file";
import type { Looks } from "./units";

const ALIGN: Record<string, string> = { center: "center", right: "right", justify: "both" };
const TWIPS = 20; // per point
/** The order that Word asks for. */
const ORDER = (
  "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku " +
  "wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents " +
  "suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange"
).split(" ");

export function settingsIn(paragraph: Element) {
  const settings = child(paragraph, "pPr") ?? create(paragraph, "pPr");
  if (!settings.parentElement) paragraph.prepend(settings);
  return settings;
}

export function changeLooks(paragraph: Element, before: Looks, now: Looks) {
  if (before.align !== now.align) setValue(put(paragraph, "jc"), ALIGN[now.align ?? ""] ?? "left");
  if (before.indent !== now.indent) setValue(put(paragraph, "ind"), String(Math.round(now.indent * TWIPS)), "left");
  if (now.pageBreak && !before.pageBreak) put(paragraph, "pageBreakBefore");
  if (before.pageBreak && !now.pageBreak) removeBreak(paragraph);
}

/** A new, empty setting in its place. */
function put(paragraph: Element, name: string) {
  const settings = settingsIn(paragraph);
  child(settings, name)?.remove();
  const el = create(paragraph, name);
  const later = ORDER.slice(ORDER.indexOf(name) + 1);
  settings.insertBefore(el, [...settings.children].find((c) => later.includes(c.localName)) ?? null);
  return el;
}

/** The break can be in the paragraph, in its style, or in an empty paragraph above, which the script doesn't show. */
function removeBreak(paragraph: Element) {
  setValue(put(paragraph, "pageBreakBefore"), "0");
  for (let el: Element | null = paragraph; el; el = el.previousElementSibling) {
    for (const mark of all(el, "br")) if (mark.getAttributeNS(mark.namespaceURI, "type") === "page") mark.remove();
    const above = el.previousElementSibling;
    if (above?.localName !== "p" || all(above, "t").length) return;
  }
}

/** Another paragraph's settings, without what holds only there. */
export function borrow(from: Element, to: Element) {
  const own = child(child(to, "pPr"), "sectPr");
  const settings = child(from, "pPr")?.cloneNode(true) as Element | undefined;
  child(to, "pPr")?.remove();
  if (settings) {
    for (const name of ["sectPr", "pageBreakBefore", "pPrChange"]) child(settings, name)?.remove();
    for (const name of ["ins", "del"]) child(child(settings, "rPr"), name)?.remove();
    to.prepend(settings);
  }
  if (own) settingsIn(to).append(own); // the page setup of everything above it
}

/** Takes a block out of the file. Page setup that hangs on it stays, and a box is never without a paragraph. */
export function removeBlock(el: Element) {
  const section = child(child(el, "pPr"), "sectPr");
  const isLast = el.localName === "p" && /^(tc|txbxContent)$/.test(el.parentElement!.localName) && !otherParagraph(el);
  if (!section && !isLast) return el.remove();
  const settings = settingsIn(el);
  if (section) settings.replaceChildren(section);
  for (const other of [...el.children]) if (other !== settings) other.remove();
}

const otherParagraph = (el: Element) => [...el.parentElement!.children].some((other) => other !== el && other.localName === "p");
