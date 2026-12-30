// Script import: DOCX, Markdown, TXT, HTML -> clean HTML for the editor.
import { marked } from "marked";
import { api, health, type Recording } from "../api";
import { esc, uid, withoutExtension } from "../util";
import type { Running } from "./pages/running";
import { splitAtLabels } from "./roles/split";
import { wordToHtml } from "./word/import";

export interface Imported {
  title: string;
  html: string;
  running: Running | null; // header and footer
  titleOrigin?: string; // the paragraph of a Word file that the title was, see word/origins.ts
}

const titleFrom = (fileName: string) => withoutExtension(fileName).replace(/_+/g, " ").trim();

/** `withOrigins` tells for every block where it stood in a Word file. */
export async function importFile(file: File, withOrigins = false): Promise<Imported> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  let html: string;
  let running: Running | null = null;
  if (ext === "docx") {
    ({ html, running } = await wordToHtml(file, withOrigins));
  } else if (ext === "md" || ext === "markdown") {
    html = await marked.parse(await file.text());
  } else if (ext === "html" || ext === "htm") {
    html = new DOMParser().parseFromString(await file.text(), "text/html").body.innerHTML;
  } else if (ext === "txt" || ext === "text" || file.type.startsWith("text/")) {
    html = (await file.text())
      .replace(/\r\n?/g, "\n")
      .split(/\n{2,}/)
      .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
      .join("");
  } else {
    throw new Error(`Unsupported file type: .${ext || "?"} (use .docx, .md or .txt)`);
  }
  return { ...normalize(await audioMarks(html), titleFrom(file.name) || "Untitled script"), running };
}

/**
 * The script title lives in its own field. A leading H1 becomes the title; remaining
 * headings shift down one level when needed, so "Heading 1" in Word = "Heading 1" here
 * (Title = h1, Heading 1 = h2, …).
 */
function normalize(html: string, fallback: string): Omit<Imported, "running"> {
  const d = new DOMParser().parseFromString(html, "text/html");
  const body = d.body;
  splitAtLabels(body);
  // drop empty paragraphs at start
  const isEmpty = (el: Element | null) => el?.tagName === "P" && !el.textContent?.trim() && !el.querySelector("img");
  while (isEmpty(body.firstElementChild)) body.firstElementChild!.remove();
  let title = fallback;
  let titleOrigin: string | undefined;
  const first = [...body.children].find((el) => el.textContent?.trim()); // a logo may stand above the title
  if (first?.tagName === "H1" && first.textContent?.trim()) {
    title = first.textContent.trim();
    titleOrigin = (first as HTMLElement).dataset.origin;
    first.remove();
  }
  if (body.querySelector("h1")) {
    for (const lvl of [3, 2, 1]) {
      body.querySelectorAll<HTMLElement>(`h${lvl}`).forEach((h) => {
        const n = d.createElement(`h${lvl + 1}`);
        n.innerHTML = h.innerHTML;
        for (const { name, value } of h.attributes) n.setAttribute(name, value);
        h.replaceWith(n);
      });
    }
  }
  return { title, titleOrigin, html: body.innerHTML };
}

/**
 * Audio marks in an imported script become pills:  [[audio: path/to/file.wav @ 12.5-19.8]]
 * A relative path is taken from the app's folder (e.g. the example episode).
 * Without the local service, or if the recording is missing, the mark stays as text.
 */
const AUDIO_MARK = /\[\[audio:\s*([^@\]]+?)\s*@\s*([\d.:]+)\s*[-–]\s*([\d.:]+)\s*\]\]/g;

function seconds(t: string) {
  return t.split(":").reduce((a, v) => a * 60 + Number(v), 0);
}

async function audioMarks(html: string): Promise<string> {
  const found = [...html.matchAll(AUDIO_MARK)];
  if (!found.length || !health) return html;
  const home = health.home || "";
  const recs = new Map<string, Recording | null>();
  let out = html;
  for (const m of found) {
    const raw = m[1].replace(/&amp;/g, "&").trim();
    const path = raw.startsWith("/") || raw.startsWith("~") || !home ? raw : `${home}/${raw}`;
    if (!recs.has(path)) recs.set(path, await api.recording(path).catch(() => null));
    const rec = recs.get(path);
    if (!rec) continue;
    const start = seconds(m[2]),
      end = seconds(m[3]);
    const words = (rec.transcript?.words || []).filter((w) => w[2] > start && w[1] < end);
    const spks = new Set(words.map((w) => w[3]).filter(Boolean));
    const attrs = {
      source: rec.path,
      name: rec.name,
      start,
      end,
      text: words.map((w) => w[0]).join(" ") || `♪ ${rec.name}`,
      speaker: spks.size === 1 ? [...spks][0] : null,
      segments: null,
      meta: { id: uid() },
    };
    out = out.replace(m[0], `<span data-clip="${esc(JSON.stringify(attrs))}" class="clip">${esc(attrs.text)}</span>`);
  }
  return out;
}
