// What stands at the top and bottom of every page: the header and footer of the open script.

export type Side = "left" | "center" | "right";
/** One line of a header or footer, as HTML. */
export type Row = Partial<Record<Side, string>>;
export interface Edges {
  header: Row[];
  footer: Row[];
}
export interface Running extends Edges {
  first?: Edges; // the first page has its own, or none
}

/** Stand for the page number and the number of pages. */
export const PAGE = "\uE000";
export const PAGES = "\uE001";
export const SIDES: Side[] = ["left", "center", "right"];

let running: Running | null = null;
let onChange = () => {};

export function setRunning(next: Running | null) {
  running = next;
  onChange();
}

export const onRunning = (redraw: () => void) => (onChange = redraw);

/** Header and footer of one page. */
export function edgesOf(page: number, pages: number) {
  if (!running) return "";
  const { header, footer } = page === 1 && running.first ? running.first : running;
  const fill = (html: string) => html.replaceAll(PAGE, String(page)).replaceAll(PAGES, String(pages));
  return fill(edge("header", header) + edge("footer", footer));
}

export const currentRunning = () => running;

/** Whether the footer already says which page it is. */
export const hasNumber = () => !!running && JSON.stringify([running.header, running.footer]).includes(PAGE);

function edge(kind: keyof Edges, rows: Row[]) {
  if (!rows.length) return "";
  const cells = rows.flatMap((row) => SIDES.map((side) => `<div class="${side}">${row[side] ?? ""}</div>`));
  return `<div class="running ${kind}">${cells.join("")}</div>`;
}
