// Shows the script on pages. The text stays one flow and the script itself is not changed: an empty space
// above the first line of a page pushes it down, and the sheets are drawn behind the text.
// In a window narrower than a page the text runs on without pages.
import { Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { type Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { $ } from "../../util";
import { measure } from "./measure";
import { PAPER, type PageStart, paginate, type Sheet } from "./model";
import { spaceAbove } from "./space";

const key = new PluginKey<DecorationSet>("pages");

export const Pages = Extension.create({
  name: "pages",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, spaces) => tr.getMeta(key) ?? spaces.map(tr.mapping, tr.doc),
        },
        props: { decorations: (state) => key.getState(state) },
        view: (view) => new PageView(view),
      }),
    ];
  },
});

class PageView {
  private page = $("#page");
  private frame = 0;
  private resized = new ResizeObserver(() => this.schedule());

  constructor(private view: EditorView) {
    for (const el of [this.page, $("#docTitle"), view.dom]) this.resized.observe(el);
    window.addEventListener("beforeprint", this.beforePrint);
    window.addEventListener("afterprint", this.afterPrint);
    this.schedule();
  }

  update(view: EditorView, before: EditorState) {
    if (!view.state.doc.eq(before.doc)) this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
    window.removeEventListener("beforeprint", this.beforePrint);
    window.removeEventListener("afterprint", this.afterPrint);
  }

  /** Once per frame, before it is painted, so the text never shows in the wrong place. */
  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (this.view.composing)
        this.schedule(); // an accent is being typed: changes now would interrupt it
      else this.layout();
    });
  }

  private layout() {
    if (this.page.hidden) return;
    const paged = this.page.offsetWidth >= PAPER.width;
    this.page.classList.toggle("continuous", !paged);
    const { sheets, starts } = paged ? paginate(measure(this.view, this.page)) : { sheets: [], starts: [] };
    drawSheets(this.page, sheets);
    this.setSpaces(starts);
  }

  private setSpaces(starts: PageStart[]) {
    const { doc, tr } = this.view.state;
    const now = key.getState(this.view.state)!.find();
    const wanted = starts.map((start) => spaceAbove(doc, start));
    const isSame = (d: Decoration, i: number) => d.from === wanted[i].from && d.to === wanted[i].to && d.spec.style === wanted[i].spec.style;
    if (now.length === wanted.length && now.sort((a, b) => a.from - b.from).every(isSame)) return;
    this.view.dispatch(tr.setMeta(key, DecorationSet.create(doc, wanted)));
  }

  /** Prints the pages as they are on screen, also from a narrow window. */
  private beforePrint = () => {
    document.body.classList.add("printing");
    this.layout();
  };
  private afterPrint = () => {
    document.body.classList.remove("printing");
    this.schedule();
  };
}

function drawSheets(page: HTMLElement, sheets: Sheet[]) {
  const last = sheets[sheets.length - 1];
  page.style.minHeight = last ? `${last.top + last.height}px` : "";
  const html = sheets
    .map(({ top, height }, i) => `<div class="sheet" style="top:${top}px;height:${height}px"><span class="label">${i + 1}</span></div>`)
    .join("");
  if ($("#sheets").innerHTML !== html) $("#sheets").innerHTML = html;
  $("#pageCount").textContent = last ? ` · ${sheets.length} ${sheets.length === 1 ? "page" : "pages"}` : "";
}
