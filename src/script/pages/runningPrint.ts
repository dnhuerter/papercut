// Headers and footers on paper. The browser draws them in the margins of its own pages, which takes text, pictures
// and one look per place, so this turns the HTML of a header into CSS.
import { type Edges, PAGE, PAGES, type Row, type Running, SIDES } from "./running";

const COUNTERS: Record<string, string> = { [PAGE]: "counter(page)", [PAGES]: "counter(pages)" };
const LOOK = ["font-family", "font-size", "color", "background-color"];

export function printRules(running: Running | null) {
  if (!running) return "";
  const page = (edges: Edges, which = "") => `@page${which} { ${boxes("top", edges.header)} ${boxes("bottom", edges.footer)} }`;
  return page(running) + (running.first ? page(running.first, ":first") : "");
}

const boxes = (edge: "top" | "bottom", rows: Row[]) =>
  SIDES.map((side) => `@${edge}-${side} { ${box(rows.map((row) => row[side] ?? ""))} }`).join(" ");

function box(lines: string[]) {
  if (!lines.some(Boolean)) return "content: none";
  const { body } = new DOMParser().parseFromString(lines.join("<br>"), "text/html");
  return [`content: ${contentOf(body)}`, "white-space: pre", ...lookOf(body)].join("; ");
}

function contentOf(node: Node): string {
  if (node instanceof Text)
    return node.data
      .split(/([\uE000\uE001])/)
      .filter(Boolean)
      .map((t) => COUNTERS[t] ?? quoted(t))
      .join(" ");
  if (node instanceof HTMLBRElement) return quoted("\n");
  if (node instanceof HTMLImageElement) return `image-set(url("${node.src}") ${node.dataset.sharpness}x)`;
  return [...node.childNodes].map(contentOf).filter(Boolean).join(" ");
}

const quoted = (text: string) => `"${text.replace(/["\\\n<]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

/** The first look there is holds for all of it. */
function lookOf(body: HTMLElement) {
  const styled = [...body.querySelectorAll<HTMLElement>("[style]")].find((el) => el.textContent);
  const look = ["font-family: sans-serif", "font-size: 10pt"]; // unless the text has its own
  look.push(...LOOK.flatMap((name) => (styled?.style.getPropertyValue(name) ? [`${name}: ${styled.style.getPropertyValue(name)}`] : [])));
  if (body.querySelector("strong")) look.push("font-weight: bold");
  if (body.querySelector("em")) look.push("font-style: italic");
  return look;
}
