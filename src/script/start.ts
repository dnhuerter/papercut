// The start screen: it shows while no script is open. A click on the name of the app leads to it.
// Every way on is there once: a file comes in on the left, "Open script" lists the scripts that are already here.
import { closeMenus, toggleMenu } from "../ui";
import { $, esc } from "../util";
import { active, openScript, state } from "./session";

let last: string | null = null; // the script that was open before

export function initStart() {
  const menu = $("#startScripts");
  $("#toStart").addEventListener("click", () => openScript(null));
  $("#startScript").addEventListener("click", () => $("#emptyImport").click());
  $("#startRecordings").addEventListener("click", () => $("#addRecBtn").click());
  $("#startOpen").addEventListener("click", () => toggleMenu(menu, $("#startOpen")));
  menu.addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-open]")?.dataset.open;
    if (!id) return;
    closeMenus();
    openScript(id);
  });
}

/** Lists the scripts: the one that was open before, then the others, the last edited first. */
export function refreshStart() {
  last = active()?.id ?? last;
  const time = (s: { id: string; updated: number }) => (s.id === last ? Number.POSITIVE_INFINITY : s.updated);
  const scripts = [...state.scripts].sort((a, b) => (time(a) < time(b) ? 1 : -1));
  $("#startOpen").hidden = !scripts.length;
  $("#startScripts").innerHTML = scripts.map((s) => `<button role="menuitem" data-open="${s.id}"><span>${esc(s.title)}</span></button>`).join("");
}
