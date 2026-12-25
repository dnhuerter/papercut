// Files in and out of the script: import by button or drop, export from the menu.
import { health } from "../api";
import { closeMenus, toast, toggleMenu } from "../ui";
import { $, esc, message } from "../util";
import { importFile } from "./import";
import { exportRoughCut } from "./roughcut";
import { active, editor, newScript } from "./session";

const EXPORT_STYLE =
  "p, li { white-space: pre-wrap } table { border-collapse: collapse } td, th { border: 1px solid #999; padding: 4px 8px; vertical-align: top }";

export function initFiles() {
  for (const id of ["#importInput", "#emptyImport"])
    $<HTMLInputElement>(id).addEventListener("change", async (e) => {
      const input = e.target as HTMLInputElement;
      await importFiles([...input.files!]);
      input.value = "";
    });
  initFileDrop();
  const menu = $("#exportMenu");
  $("#exportBtn").addEventListener("click", () => toggleMenu(menu, $("#exportBtn")));
  menu.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-export]");
    if (button) exportScript(button.dataset.export!);
  });
}

async function importFiles(files: File[]) {
  for (const f of files) {
    try {
      const { title, html, running } = await importFile(f);
      newScript(title, html, active()?.folderId ?? null, running);
      toast(`Imported “${title}”`);
    } catch (e) {
      toast(message(e));
    }
  }
}

/** Files can be dropped anywhere in the window. */
function initFileDrop() {
  const overlay = $("#dropOverlay");
  let depth = 0; // dragenter and dragleave also fire for every element on the way
  const isFileDrag = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
  window.addEventListener("dragenter", (e) => {
    if (!isFileDrag(e)) return;
    depth++;
    overlay.hidden = false;
  });
  window.addEventListener("dragleave", (e) => {
    if (!isFileDrag(e)) return;
    depth = Math.max(0, depth - 1);
    overlay.hidden = depth === 0;
  });
  window.addEventListener("dragover", (e) => isFileDrag(e) && e.preventDefault());
  window.addEventListener("drop", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    importFiles([...e.dataTransfer!.files]);
  });
}

function exportScript(kind: string) {
  const s = active();
  closeMenus();
  if (!s) return;
  const name = s.title.replace(/[\\/:*?"<>|]+/g, "-");
  if (kind === "print") window.print();
  else if (kind === "aaf") {
    if (health) exportRoughCut(s.title, editor);
    else toast("Start the ScriptToPod service to export audio");
  } else if (kind === "html") {
    const title = esc(s.title);
    const text = editor.getHTML().replaceAll("break-before: page", "page-break-before: always"); // the older name, for Word
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${EXPORT_STYLE}</style></head><body><h1>${title}</h1>${text}</body></html>`;
    download(`${name}.html`, html, "text/html");
  } else download(`${name}.txt`, `${s.title}\n\n${editor.getText({ blockSeparator: "\n\n" })}\n`, "text/plain");
}

function download(name: string, data: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
