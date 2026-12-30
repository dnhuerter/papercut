// Files in and out of the script: import by button or drop, export from the menu.
import { health } from "../api";
import { closeMenus, toast, toggleMenu } from "../ui";
import { $, message } from "../util";
import { importFile } from "./import";
import { exportName, keepOriginal, loadOriginal } from "./original";
import { exportRoughCut } from "./roughcut";
import { active, editor, newScript, UNTITLED } from "./session";
import { toWord } from "./toWord/export";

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
      const original = await keepOriginal(f).catch(() => null); // the script itself is there, so it goes on
      newScript(title, html, active()?.folderId ?? null, { ...(running && { running }), ...(original && { original }) });
      toast(original === null ? `Imported “${title}”, but its Word file could not be kept for the export` : `Imported “${title}”`);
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

async function exportScript(kind: string) {
  const s = active();
  closeMenus();
  if (!s) return;
  const name = s.title.replace(/[\\/:*?"<>|]+/g, "-");
  if (kind === "print") window.print();
  else if (kind === "aaf") {
    if (health) exportRoughCut(s.title, editor);
    else toast("Start the Papercut service to export audio");
  } else if (kind === "docx") {
    try {
      const original = s.original && (await loadOriginal(s.original).catch((e) => toast(`${message(e)}, so the document is written anew`)));
      const title = s.title === UNTITLED ? "" : s.title;
      download(exportName(name, s.original), await toWord(s, title, editor.getJSON(), editor.schema, original || undefined));
    } catch (e) {
      toast(`The Word document could not be written: ${message(e)}`);
      throw e; // for the console: it is a mistake in the app
    }
  } else download(`${name}.txt`, new Blob([`${s.title}\n\n${editor.getText({ blockSeparator: "\n\n" })}\n`], { type: "text/plain;charset=utf-8" }));
}

function download(name: string, file: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
