// What of a host line is said: without its label, and without directions in brackets.
import { readLabel } from "./label";

const BRACKETS = /\[[^\]]*\]|\([^)]*\)|\*[^*\n]*\*/g;
/** The colon after a label; not the one in "12:30" or "Moderator:in". */
const COLON = /(?<!\d(?=:\d)):(?!in(?:nen)?\b)/;
const SEPARATORS = [/\s*\t\s*|\s+[–—-]\s+/, /(?<=^(?:MOD|HOST|OT|O-TON|OFF|VO)) /]; // for labels without a colon

export function spokenText(line: string) {
  return withoutLabel(line.trim())
    .replace(BRACKETS, " ")
    .replace(/\s+/g, " ")
    .replace(/ (?=[.,!?;:…])/g, "")
    .trim();
}

function withoutLabel(line: string) {
  const label = readLabel(line);
  if (!label) return line;
  if (label.alone) return "";
  const text = line.replace(/^[-–•]\s+/, "");
  const [, inside, after] = /^\[([^\]]+)\]\s*:?\s*(.*)$/s.exec(text) ?? /^\(([^)]+)\)\s*:?\s*(.*)$/s.exec(text) ?? [];
  if (inside) return `${COLON.test(inside) ? afterFirst(inside, COLON) : ""} ${after}`;
  const separator = [COLON, ...SEPARATORS].find((s) => readLabel(`${text.split(s)[0]}:`)?.text === label.text);
  return separator ? afterFirst(text, separator) : text;
}

const afterFirst = (text: string, separator: RegExp) => text.slice(text.search(separator)).replace(separator, "");
