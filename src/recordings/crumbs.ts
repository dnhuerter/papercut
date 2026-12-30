// The path above the folder list or recording, and the button that leads one step back.
// Every folder in it is a way back. Those without room are in the "…" menu, so the names stay readable.
import { health } from "../api";
import { icon } from "../icons";
import { closeMenus, toggleMenu } from "../ui";
import { $, esc } from "../util";
import { go, view } from "./context";
import { folded, isInside, type Step, trail } from "./trail";

const START = "All projects and folders";

let steps: Step[] = []; // the folders on the path, without the start
let back: string | null = null; // where the back button leads, null for the start

export const crumbsHtml = () => `
  <button class="iconBtn" id="srcBack" hidden>${icon("back")}</button>
  <div id="trail"><div class="crumbs" id="srcCrumbs"></div>
  <div class="menu crumbMenu" id="crumbMenu" hidden></div></div>`;

/** `below`: the name of a recording or search that sits inside the folder. */
export function showCrumbs(path: string | null, below?: string) {
  const place = document.getElementById("folderPath");
  if (place && path && !below) place.append($("#trail"));
  else $(".srcHeadActions").before($("#trail"));
  const root = rootOf(path);
  steps = path && root ? trail(path, root, view().projects || []) : [];
  steps = steps.map((s) => ({ ...s, name: view().projectNames?.[s.path] || s.name }));
  const ways = below ? steps : steps.slice(0, -1);
  back = ways.at(-1)?.path ?? null;
  const here = below ?? steps.at(-1)?.name;
  showBack(here !== undefined, ways.at(-1)?.name ?? START);
  $("#srcCrumbs").innerHTML =
    here === undefined
      ? `<span class="crumb cur">Recordings</span>`
      : `<button class="crumb start" data-path="" title="${START}" aria-label="${START}">${icon("home", 16)}</button>${ways.map(link).join("")}${last(here)}`;
  fit();
}

const SEPARATOR = `<span class="crumbSep" aria-hidden="true">${icon("chevron", 12)}</span>`;

const nameOf = (name: string, project: boolean) => `${project ? "★ " : ""}${esc(name)}`;

const link = ({ name, path, project }: Step) =>
  `<span class="step">${SEPARATOR}<button class="crumb" data-path="${esc(path)}" title="${esc(path)}">${nameOf(name, project)}</button></span>`;

const last = (name: string) =>
  `<span class="step">${SEPARATOR}<span class="crumb cur" aria-current="page" title="${esc(name)}">${esc(name)}</span></span>`;

function showBack(show: boolean, name: string) {
  const button = $("#srcBack");
  button.hidden = !show;
  button.title = `Back to ${name}`;
  button.setAttribute("aria-label", button.title);
}

export function initCrumbs() {
  const box = $("#srcCrumbs");
  const menu = $("#crumbMenu");
  $("#srcBack").onclick = () => go.folder(back);
  box.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const dots = target.closest<HTMLElement>("#crumbDots");
    if (dots) {
      menu.style.left = `${dots.offsetLeft}px`;
      toggleMenu(menu, dots);
    } else follow(target);
  });
  menu.addEventListener("click", (e) => follow(e.target as HTMLElement));
  new ResizeObserver(fit).observe(box);
}

function follow(target: HTMLElement) {
  const path = target.closest<HTMLElement>("[data-path]")?.dataset.path;
  if (path === undefined) return;
  closeMenus();
  go.folder(path || null);
}

/** Moves the upper folders into the menu until the rest can be read. */
function fit() {
  const box = $("#srcCrumbs");
  const all = [...box.querySelectorAll<HTMLElement>(".step")];
  $("#crumbMenu").hidden = true;
  document.querySelector(".dots")?.remove();
  for (const step of all) step.hidden = false;
  if (all.length < 2) return;
  box.classList.add("measuring");
  const widths = all.map((step) => step.offsetWidth);
  const start = $(".start", box).offsetWidth;
  box.classList.remove("measuring");
  const count = folded(widths, box.clientWidth - start, DOTS_WIDTH);
  if (!count) return;
  for (const step of all.slice(0, count)) step.hidden = true;
  all[count].insertAdjacentHTML("beforebegin", DOTS);
  $("#crumbMenu").innerHTML = steps
    .slice(0, count)
    .map(
      ({ name, path, project }, depth) =>
        `<button data-path="${esc(path)}" title="${esc(path)}" style="padding-left:${12 + depth * 14}px">${icon("folder", 16)}<span>${nameOf(name, project)}</span></button>`,
    )
    .join("");
}

const DOTS_WIDTH = 46;
const DOTS = `<span class="dots">${SEPARATOR}<button class="crumb" id="crumbDots" data-menu aria-haspopup="menu" aria-expanded="false" title="Folders above" aria-label="Folders above">…</button></span>`;

/** The allowed folder a path is in, none for a single file picked from elsewhere. */
export const rootOf = (path: string | null) => health?.roots.find((r) => path && isInside(path, r));
