// Font and size of a piece of text in Word.
import { all, child, value, type WordFile } from "./file";

const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";
const GENERIC: Record<string, string> = { roman: "serif", modern: "monospace" };

/** The font as CSS, with a similar one for computers that don't have it. `places` are text settings, the closest first. */
export function fontOf(places: (Element | undefined)[], word: WordFile): string | undefined {
  for (const place of places) {
    const name = nameOf(child(place, "rFonts"), word.theme);
    if (name) return `"${name.replace(/["\\]/g, "")}", ${genericOf(name, word.fonts)}`;
  }
  return undefined;
}

function nameOf(fonts: Element | undefined, theme: Document) {
  const fromTheme = value(fonts, "asciiTheme") || value(fonts, "hAnsiTheme");
  return (fromTheme && themeFont(fromTheme, theme)) || value(fonts, "ascii") || value(fonts, "hAnsi");
}

/** "minorHAnsi" is the font for text in the theme, "majorHAnsi" the one for headings. */
function themeFont(name: string, theme: Document) {
  const fonts = theme.getElementsByTagNameNS(DRAWING, name.startsWith("major") ? "majorFont" : "minorFont")[0];
  return fonts?.getElementsByTagNameNS(DRAWING, "latin")[0]?.getAttribute("typeface") || "";
}

function genericOf(name: string, fonts: Document) {
  const font = all(fonts, "font").find((f) => value(f, "name") === name);
  return GENERIC[value(child(font, "family"))] ?? "sans-serif";
}

/** In points. Word counts in halves. */
export function sizeOf(places: (Element | undefined)[]): number | undefined {
  return Number(places.map((p) => value(child(p, "sz"))).find(Boolean)) / 2 || undefined;
}
