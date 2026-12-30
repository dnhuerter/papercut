// The list in the folder browser, in groups: projects, folders, recordings. HTML and the filter, no requests.
import type { Listing } from "../api";
import { icon } from "../icons";
import { $, baseName, esc, hms } from "../util";
import { isInside } from "./trail";

type FileEntry = Listing["files"][number];

/** The two folders above, enough to tell projects with the same name apart. The whole path is in the tooltip. */
const placeOf = (path: string) => path.split("/").slice(1, -1).slice(-2).join(" / ");
const HEADS = `<th class="num">Duration</th><th>Transcript</th><th class="num">Modified</th>`;

export function listHtml({ path, dirs, files }: Listing, projects: string[], names: Record<string, string> = {}) {
  const atStart = !path;
  const groups = [
    atStart &&
      group(
        "Projects",
        projects.map((p) => projectRow(p, names[p] || baseName(p))),
      ),
    group(
      atStart ? "Folders" : "",
      dirs.map((d) => folderRow(d, atStart)),
    ),
    group(
      atStart ? "Single recordings" : "Recordings",
      files.map((f) => fileRow(f, atStart)),
      HEADS,
    ),
  ];
  return `<table class="list">${groups.filter(Boolean).join("")}</table>
    <p class="hint" id="noMatch" hidden>Nothing here matches the filter.</p>
    ${dirs.length || files.length ? "" : `<p class="hint">No folders or recordings here.</p>`}`;
}

/** Column names only stand where the rows have these columns. */
const group = (name: string, rows: string[], heads = `<th colspan="3"></th>`) =>
  rows.length &&
  `<tbody>${name ? `<tr class="groupHead"><th scope="rowgroup">${name}<span class="groupCount">${rows.length}</span></th>${heads}</tr>` : ""}${rows.join("")}</tbody>`;

const GO = `<td class="goIn">${icon("chevron", 14)}</td>`;

const projectRow = (path: string, name: string) =>
  `<tr class="projRow" data-dir="${esc(path)}" data-name="${esc(name.toLowerCase())}"><td><div class="nm"><span class="star">★</span><span class="projectName">${esc(name)}</span></div></td><td colspan="2" class="place" title="${esc(path)}">${esc(placeOf(path))}</td>${GO}</tr>`;

const folderRow = ({ name, path }: Listing["dirs"][number], atStart: boolean) =>
  `<tr data-dir="${esc(path)}" data-name="${esc(name.toLowerCase())}"><td${atStart ? "" : ` colspan="3"`}><div class="nm">${icon("folder", 14)}${esc(baseName(name))}</div></td>${atStart ? `<td colspan="2" class="place" title="${esc(path)}">${esc(placeOf(path))}</td>` : ""}${GO}</tr>`;

/** `picked`: a single file on the list at the start, which can be taken off it again. */
function fileRow(f: FileEntry, picked: boolean) {
  const unlist = `<button class="iconBtn unlist" title="Take off this list. The file stays." aria-label="Take ${esc(f.name)} off this list">${icon("close", 14)}</button>`;
  const modified = new Date(f.modified * 1000).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  return `<tr data-file="${esc(f.path)}" data-name="${esc(f.name.toLowerCase())}">
    <td><div class="nm">${icon("wave", 14)}${esc(f.name)}${picked ? unlist : ""}</div></td>
    <td class="num digits">${f.duration ? hms(f.duration) : "–"}</td>
    <td class="state">${f.transcript ? `<span class="tag">Ready</span>` : `<span class="tag muted">None</span>`}</td>
    <td class="num">${modified}</td></tr>`;
}

export function wireFilter(body: HTMLElement) {
  $("#srcFilter").addEventListener("input", (e) => {
    const query = (e.target as HTMLInputElement).value.toLowerCase();
    let matches = 0;
    for (const rows of body.querySelectorAll<HTMLElement>(".list tbody")) {
      const all = [...rows.querySelectorAll<HTMLElement>("tr[data-name]")];
      for (const row of all) row.hidden = !row.dataset.name!.includes(query);
      const left = all.filter((row) => !row.hidden).length;
      rows.hidden = !left; // no heading above nothing
      matches += left;
    }
    $("#noMatch").hidden = !!matches || !query || query.trim().length >= 2;
  });
}

/** After going back: marks the row the user came from, and scrolls to it. */
export function markOrigin(body: HTMLElement, from: string | null) {
  if (!from) return;
  const rows = [...body.querySelectorAll<HTMLElement>("tr[data-name]")];
  const row = rows.find((r) => isInside(from, (r.dataset.dir ?? r.dataset.file)!));
  row?.classList.add("cameFrom");
  row?.scrollIntoView({ block: "nearest" });
}
