// The formatting bar: buttons change the selection, the selection updates the buttons.
import { icon } from "../icons";
import { closeMenus, toggleMenu } from "../ui";
import { $ } from "../util";
import { ALIGNMENTS, BODY_SIZE, HEADING_SIZES } from "./formats";
import { insertPageBreak } from "./pages/break";
import { editor } from "./session";

const chain = () => editor.chain().focus();
const alignment = () => ALIGNMENTS.find((a) => editor.isActive({ textAlign: a })) || "left";

const COMMANDS: Record<string, () => void> = {
  undo: () => chain().undo().run(),
  redo: () => chain().redo().run(),
  bold: () => chain().toggleBold().run(),
  italic: () => chain().toggleItalic().run(),
  underline: () => chain().toggleUnderline().run(),
  strike: () => chain().toggleStrike().run(),
  bulletList: () => chain().toggleBulletList().run(),
  orderedList: () => chain().toggleOrderedList().run(),
  pageBreak: () => insertPageBreak(editor),
};

export function initToolbar() {
  const bar = $("#formatbar");
  // keep editor selection when clicking buttons (selects still need focus)
  bar.addEventListener("mousedown", (e) => (e.target as HTMLElement).closest("button") && e.preventDefault());
  bar.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-cmd]");
    if (button) COMMANDS[button.dataset.cmd!]();
  });
  $("#styleSelect").addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v === "p") chain().setParagraph().run();
    else
      chain()
        .setHeading({ level: Number(v) as 1 | 2 | 3 | 4 })
        .run();
  });
  $("#sizeSelect").addEventListener("change", (e) => {
    const size = Number((e.target as HTMLSelectElement).value);
    // choosing the default removes any explicit size
    if (size === BODY_SIZE) chain().unsetFontSize().run();
    else chain().setFontSize(`${size}pt`).run();
  });
  $("#alignBtn").addEventListener("click", () => {
    const next = ALIGNMENTS[(ALIGNMENTS.indexOf(alignment()) + 1) % ALIGNMENTS.length];
    chain().setTextAlign(next).run();
  });
  initColors();
}

function initColors() {
  const palette = $("#palette");
  $("#colorBtn").addEventListener("click", () => toggleMenu(palette, $("#colorBtn")));
  palette.addEventListener("click", (e) => {
    const swatch = (e.target as HTMLElement).closest<HTMLElement>("[data-color]");
    if (!swatch) return;
    if (swatch.dataset.color) chain().setColor(swatch.dataset.color).run();
    else chain().unsetColor().run();
    closeMenus();
  });
}

/** A size from Word that is not in the list is added to it. */
function showSize(size: number) {
  const select = $<HTMLSelectElement>("#sizeSelect");
  if (![...select.options].some((o) => o.value === String(size))) {
    const next = [...select.options].find((o) => Number(o.value) > size);
    select.add(new Option(String(size), String(size)), next ?? null);
  }
  select.value = String(size);
}

/** Shows the formatting of the text under the cursor. */
export function syncToolbar() {
  document.querySelectorAll<HTMLButtonElement>("#formatbar [data-cmd]").forEach((b) => {
    const cmd = b.dataset.cmd!;
    if (cmd === "undo") b.disabled = !editor.can().undo();
    else if (cmd === "redo") b.disabled = !editor.can().redo();
    else b.classList.toggle("on", editor.isActive(cmd));
  });
  const level = [1, 2, 3, 4].find((l) => editor.isActive("heading", { level: l }));
  const { fontSize, color } = editor.getAttributes("textStyle") as { fontSize?: string; color?: string };
  $<HTMLSelectElement>("#styleSelect").value = String(level ?? "p");
  showSize(fontSize ? parseFloat(fontSize) : level ? HEADING_SIZES[level] : BODY_SIZE);
  $("#colorBar").style.background = color || "var(--ink)";
  const align = alignment();
  $("#alignBtn").innerHTML = icon(`align${align}`);
  $("#alignBtn").title = `Align ${align} · click to cycle`;
  $("#commentBtn").lastChild!.textContent = editor.state.selection.empty ? "Comments" : "Comment";
}
