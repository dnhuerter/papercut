// What the user may look at when there is time, in script order: lines without a certain speaker, quotes
// without a clip and clips to check. Nothing here gets in the way of writing.
import { closeMenus, toggleMenu } from "../../ui";
import { $, esc } from "../../util";
import { recordings } from "../nearby/model";
import { placeAgain, transcribeRest, untranscribedRecordings } from "../nearby/place";
import { currentPlan } from "../read/read";
import { editor, state } from "../session";

interface Row {
  pos: number;
  kind: string;
  text: string;
}
let last = 0; // the place that was looked at last: the list goes on from there

export function initReview(toggleRoles: () => void) {
  const button = $("#rolesBtn");
  const menu = $("#rolesMenu");
  button.addEventListener("click", () => {
    if (!menu.hidden) return closeMenus();
    const doc = editor.state.doc;
    const { rows, missing } = readRows();
    if (!rows.length) return toggleRoles();
    menu.innerHTML = `<button id="toggleLabels">${state.roles === false ? "Show" : "Hide"} speakers</button>${actions(missing)}${rows.map(rowHtml).join("")}`;
    toggleMenu(menu, button);
    const next = rows.findIndex(({ pos }) => pos >= last);
    menu.scrollTop = next > 0 ? menu.querySelectorAll<HTMLElement>("[data-pos]")[next].offsetTop : 0;
    menu.onclick = (e) => {
      const row = (e.target as HTMLElement).closest("button");
      if (!row) return;
      closeMenus();
      if (row.dataset.pos) return editor.state.doc === doc && show(Number(row.dataset.pos), toggleRoles);
      if (row.id === "toggleLabels") toggleRoles();
      else if (row.id === "placeAgain") placeAgain();
      else void transcribeRest();
    };
  });
}

function readRows() {
  const { doc } = editor.state;
  const { guesses, quotes } = currentPlan();
  const excerpt = (pos: number) => doc.nodeAt(pos)!.textContent.trim();
  const rows: Row[] = [
    ...guesses.map((pos) => ({ pos, kind: "Check speaker", text: excerpt(pos) })),
    ...quotes.map((pos) => ({ pos, kind: "Missing clip", text: excerpt(pos) })),
  ];
  doc.descendants((node, pos) => {
    const { check } = node.attrs.meta ?? {};
    if (node.type.name === "clip" && check) rows.push({ pos, kind: `Check clip · ${check}`, text: node.attrs.text });
  });
  return { rows: rows.sort((a, b) => a.pos - b.pos), missing: quotes.length };
}

const rowHtml = ({ pos, kind, text }: Row) => `<button data-pos="${pos}"><small>${esc(kind)}</small><span>${esc(text.slice(0, 170))}</span></button>`;

/** What may bring the missing clips. */
function actions(missing: number) {
  if (!missing || !state.sources?.folder) return "";
  const rest = untranscribedRecordings();
  const transcribe = `<button id="transcribeRest">Transcribe ${recordings(rest)} without a transcript</button>`;
  return `<button id="placeAgain">Look for missing clips again</button>${rest ? transcribe : ""}`;
}

function show(pos: number, toggleRoles: () => void) {
  if (state.roles === false) toggleRoles();
  last = pos;
  const node = editor.state.doc.nodeAt(pos)!;
  const chain = editor.chain().focus();
  if (node.type.name === "clip") chain.setNodeSelection(pos).run();
  else chain.setTextSelection({ from: pos + 1, to: pos + 1 + node.content.size }).run();
  (editor.view.nodeDOM(pos) as HTMLElement)?.scrollIntoView({ block: "center" });
}
