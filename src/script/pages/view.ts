// Shows the script on pages. The text stays one flow and the script itself is not changed: an empty space
// above the first line of a page pushes it down, and the sheets are drawn behind the text.
import { Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { type Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { $ } from "../../util";
import { positionComments } from "./cards";
import { measure } from "./measure";
import { type PageStart, paginate, type Sheet } from "./model";
import { edgesOf, hasNumber, onRunning } from "./running";
import { fitPage } from "./scale";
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
    for (const el of [this.page, $("#docTitle"), view.dom, $(".pageRow"), $("#comments")]) this.resized.observe(el);
    window.addEventListener("beforeprint", this.beforePrint);
    onRunning(() => this.schedule());
    this.schedule();
  }

  update(view: EditorView, before: EditorState) {
    if (!view.state.doc.eq(before.doc)) this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
    window.removeEventListener("beforeprint", this.beforePrint);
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
    const { sheets, starts } = paginate(measure(this.view, this.page));
    drawSheets(this.page, sheets);
    fitPage(this.page);
    this.setSpaces(starts);
    positionComments();
  }

  private setSpaces(starts: PageStart[]) {
    const { doc, tr } = this.view.state;
    const now = key.getState(this.view.state)!.find();
    const wanted = starts.map((start) => spaceAbove(doc, start));
    // WebKit can alternate between adjacent subpixel heights after laying out a space.
    const isSame = (d: Decoration, i: number) =>
      d.from === wanted[i].from && d.spec.inside === starts[i].inside && d.to === wanted[i].to && Math.abs(d.spec.space - starts[i].space) < 0.25;
    if (now.length === wanted.length && now.sort((a, b) => a.from - b.from || a.spec.inside - b.spec.inside).every(isSame)) return;
    this.view.dispatch(tr.setMeta(key, DecorationSet.create(doc, wanted)));
  }

  /** The last change may not be laid out yet. */
  private beforePrint = () => this.layout();
}

function drawSheets(page: HTMLElement, sheets: Sheet[]) {
  const last = sheets[sheets.length - 1];
  page.style.minHeight = `${last.top + last.height}px`;
  const number = (page: number) => (hasNumber() ? "" : `<span class="label">${page}</span>`);
  const html = sheets
    .map(
      ({ top, height }, i) =>
        `<div class="sheet" style="--i:${i};top:${top}px;height:${height}px">${edgesOf(i + 1, sheets.length)}${number(i + 1)}</div>`,
    )
    .join("");
  if ($("#sheets").innerHTML !== html) $("#sheets").innerHTML = html;
  $("#pageCount").textContent = ` · ${sheets.length} ${sheets.length === 1 ? "page" : "pages"}`;
}
