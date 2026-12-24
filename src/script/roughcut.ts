// Rough cut for the audio editor: sends the script's clips (in order, with the text between
// them) to the local service, which writes an AAF, one WAV per track, a mix and a cut list.
import type { Editor } from "@tiptap/core";
import { api } from "../api";
import { toast } from "../ui";
import { baseName, esc, message, pad } from "../util";
import { type ClipAttrs, parts } from "./clip/model";

export type RoughCutItem =
  { type: "text"; text: string } | { type: "clip"; source: string; name: string; speaker: string | null; text: string; parts: [number, number][] };

interface Result {
  folder: string;
  duration: number;
  files: { aaf?: string; mix: string; cutlist?: string };
  tracks: { no: number; name: string }[];
  clips: number;
  checks: Record<string, string>;
  warnings: string[];
}

/** Script order: text runs (headings left out, they are not spoken) and clips. */
export function collectItems(editor: Editor): RoughCutItem[] {
  const items: RoughCutItem[] = [];
  let text = "";
  const flush = () => {
    if (text.trim()) items.push({ type: "text", text: text.trim() });
    text = "";
  };
  editor.state.doc.descendants((node, _pos, parent) => {
    if (node.type.name === "heading") return false;
    if (node.isText && parent?.type.name !== "heading") text += node.text;
    else if (node.type.name === "clip") {
      flush();
      const a = node.attrs;
      items.push({
        type: "clip",
        source: a.source,
        name: a.name,
        speaker: a.speaker,
        text: a.text,
        parts: parts(a as ClipAttrs).map((p) => [p.start, p.end] as [number, number]),
      });
    } else if (node.isBlock) text += " ";
    return true;
  });
  flush();
  return items;
}

let busy = false;

export async function exportRoughCut(title: string, editor: Editor) {
  if (busy) return;
  const items = collectItems(editor);
  if (!items.some((i) => i.type === "clip")) return toast("Drag passages from a recording into the script first");
  busy = true;
  const sheet = openSheet();
  sheet.body.innerHTML = `<p class="rcStep">Starting …</p>`;
  try {
    const { job } = await api.exportRoughCut(title, items);
    for (;;) {
      await new Promise((r) => setTimeout(r, 700));
      const j = await api.job(job);
      if (j.state === "running") {
        sheet.body.innerHTML = `<p class="rcStep">${esc(j.step || "Working")} …</p>`;
        continue;
      }
      if (j.state === "error") throw new Error(j.error || "Export failed");
      if (j.state !== "done") throw new Error("Export was interrupted. Is the service still running?");
      showResult(sheet, j.result as Result);
      break;
    }
  } catch (e) {
    sheet.title.textContent = "Rough cut failed";
    sheet.body.innerHTML = `<p class="rcError">${esc(message(e))}</p>`;
  } finally {
    busy = false;
  }
}

function showResult(sheet: ReturnType<typeof openSheet>, r: Result) {
  sheet.title.textContent = "Rough cut is ready";
  const m = Math.floor(r.duration / 60),
    s = Math.round(r.duration % 60);
  const okLine = (k: string, label: string) => {
    const v = r.checks[k];
    if (!v) return "";
    const ok = v.startsWith("ok");
    return `<li class="${ok ? "ok" : "warn"}"><b>${label}</b> ${esc(v.replace(/^(ok|warning|skipped): /, ""))}</li>`;
  };
  sheet.body.innerHTML = `
    <p class="rcSummary">${m}:${pad(s)} min · ${r.clips} clip${r.clips === 1 ? "" : "s"} · ${r.tracks.length} track${r.tracks.length === 1 ? "" : "s"}</p>
    <ul class="rcFiles">
      ${r.files.aaf ? `<li>${esc(baseName(r.files.aaf))}</li>` : ""}
      <li>Tracks/ ${r.tracks.map((t) => esc(t.name)).join(", ")}</li>
      <li>${esc(baseName(r.files.mix))}</li>
      ${r.files.cutlist ? `<li>${esc(baseName(r.files.cutlist))}</li>` : ""}
    </ul>
    <ul class="rcChecks">
      ${okLine("sync", "In sync")}${okLine("drift", "Drift")}${okLine("duplicates", "Duplicates")}${okLine("aaf", "AAF")}
    </ul>
    ${r.warnings.length ? `<div class="rcWarn"><p>Please look at</p><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
    <div class="rcActions"><button class="pill dark" data-reveal>Show in Finder</button></div>`;
  sheet.body
    .querySelector("[data-reveal]")
    ?.addEventListener("click", () => api.reveal(r.files.aaf || r.files.mix).catch((e) => alertIn(sheet.body, message(e))));
}

function alertIn(el: HTMLElement, msg: string) {
  el.querySelector(".rcError")?.remove();
  el.insertAdjacentHTML("beforeend", `<p class="rcError">${esc(msg)}</p>`);
}

function openSheet() {
  document.querySelector(".rcSheet")?.remove();
  const wrap = document.createElement("div");
  wrap.className = "rcSheet";
  wrap.innerHTML = `<div class="rcCard" role="dialog" aria-modal="true" aria-labelledby="rcTitle">
    <div class="rcHead"><h3 id="rcTitle">Rough cut for the audio editor</h3><button class="rcClose" aria-label="Close">×</button></div>
    <div class="rcBody"></div></div>`;
  document.body.append(wrap);
  const close = () => {
    wrap.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
  document.addEventListener("keydown", onKey);
  wrap.querySelector(".rcClose")!.addEventListener("click", close);
  wrap.addEventListener("mousedown", (e) => e.target === wrap && !busy && close());
  return { title: wrap.querySelector<HTMLElement>("#rcTitle")!, body: wrap.querySelector<HTMLElement>(".rcBody")! };
}
