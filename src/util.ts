// Small helpers used everywhere.

export const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector(selector) as T;

/** Text that is safe inside HTML and inside attributes. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const pad = (n: number) => String(n).padStart(2, "0");

/** HH:MM:SS without milliseconds. */
export function hms(seconds: number) {
  const t = Math.max(0, Math.floor(seconds || 0));
  return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map(pad).join(":");
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** File name without folders. */
export const baseName = (path: string) => path.split("/").pop() || path;

export const withoutExtension = (name: string) => name.replace(/\.[^.]+$/, "");

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The current value of a CSS variable, for drawing on a canvas. */
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);
