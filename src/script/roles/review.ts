// The same lines skipped by the table read, shown in script order with enough text to identify each one.
import { closeMenus, toggleMenu } from "../../ui";
import { $, esc } from "../../util";
import { currentPlan } from "../read/read";
import { editor, state } from "../session";

export function initReview(toggleRoles: () => void) {
  const button = $("#rolesBtn");
  const menu = $("#rolesMenu");
  button.addEventListener("click", () => {
    if (!menu.hidden) return closeMenus();
    const { guesses, quotes } = currentPlan();
    if (!guesses.length && !quotes.length) return toggleRoles();
    const doc = editor.state.doc;
    const missing = new Set(quotes);
    const rows = [...guesses, ...quotes]
      .sort((a, b) => a - b)
      .map((pos) => {
        const excerpt = doc.nodeAt(pos)!.textContent.trim().slice(0, 170);
        return `<button data-pos="${pos}"><small>${missing.has(pos) ? "Missing clip" : "Check speaker"}</small><span>${esc(excerpt)}</span></button>`;
      });
    menu.innerHTML = `<button id="toggleLabels">${state.roles === false ? "Show" : "Hide"} speakers</button>${rows.join("")}`;
    toggleMenu(menu, button);
    menu.scrollTop = 0;
    menu.onclick = (e) => {
      const row = (e.target as HTMLElement).closest("button");
      if (!row) return;
      closeMenus();
      if (row.id === "toggleLabels") return toggleRoles();
      if (editor.state.doc !== doc) return;
      if (state.roles === false) toggleRoles();
      const pos = Number(row.dataset.pos);
      editor
        .chain()
        .focus()
        .setTextSelection({ from: pos + 1, to: pos + 1 + doc.nodeAt(pos)!.content.size })
        .run();
      (editor.view.nodeDOM(pos) as HTMLElement)?.scrollIntoView({ block: "center" });
    };
  });
}
