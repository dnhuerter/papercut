// Script import: DOCX, Markdown, TXT, HTML -> clean HTML for the editor.
import mammoth from "mammoth";
import { marked } from "marked";
import { api, health, type Recording } from "../api";
import { esc, uid, withoutExtension } from "../util";

export interface Imported {
  title: string;
  html: string;
}

const titleFrom = (fileName: string) => withoutExtension(fileName).replace(/_+/g, " ").trim();

export async function importFile(file: File): Promise<Imported> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  let html: string;
  if (ext === "docx") {
    const res = await mammoth.convertToHtml(
      { arrayBuffer: await file.arrayBuffer() },
      {
        styleMap: [
          "p[style-name='Title'] => h1:fresh",
          "p[style-name='Titel'] => h1:fresh",
          "p[style-name='Subtitle'] => h2:fresh",
          "p[style-name='Untertitel'] => h2:fresh",
          "u => u",
          "strike => s",
        ],
      },
    );
    html = res.value;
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
  return normalize(await audioMarks(html), titleFrom(file.name) || "Untitled script");
}

/**
 * The script title lives in its own field. A leading H1 becomes the title; remaining
 * headings shift down one level when needed, so "Heading 1" in Word = "Heading 1" here
 * (Title = h1, Heading 1 = h2, …).
 */
function normalize(html: string, fallback: string): Imported {
  const d = new DOMParser().parseFromString(html, "text/html");
  const body = d.body;
  // drop empty paragraphs at start
  while (body.firstElementChild && !body.firstElementChild.textContent?.trim() && body.firstElementChild.tagName === "P")
    body.firstElementChild.remove();
  let title = fallback;
  const first = body.firstElementChild;
  if (first?.tagName === "H1" && first.textContent?.trim()) {
    title = first.textContent.trim();
    first.remove();
  }
  if (body.querySelector("h1")) {
    for (const lvl of [3, 2, 1]) {
      body.querySelectorAll(`h${lvl}`).forEach((h) => {
        const n = d.createElement(`h${lvl + 1}`);
        n.innerHTML = h.innerHTML;
        h.replaceWith(n);
      });
    }
  }
  return { title, html: body.innerHTML };
}

/**
 * Audio marks in an imported script become pills:  [[audio: path/to/file.wav @ 12.5-19.8]]
 * A relative path is taken from the ScriptToPod folder (e.g. the example episode).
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
