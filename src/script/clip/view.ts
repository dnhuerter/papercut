// A clip in the script ("pill"): its words, the two handles and the cut panel, put together as one node view.
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { Decoration, EditorView, NodeView } from "@tiptap/pm/view";
import { onRecordingLoaded, type Word, wordsNear } from "../../audio/recordings";
import { speakerColor } from "../../speakers";
import { deleteClip, selectBeyondClip, selectClip } from "./around";
import { dragClip } from "./drag";
import { insideKeys } from "./inside";
import { bare, clipSpeaker, renderLabel } from "./label";
import { type ClipAttrs, checked, cutWords, isValid, takeOut } from "./model";
import { type InsideStart, splitClip, startsIn } from "./pages";
import { type ClipHost, CutPanel } from "./panel";
import { isOnText, isOnWords, selectedWords, WordCursor } from "./words";

export class ClipView implements NodeView, ClipHost {
  readonly dom = document.createElement("span");
  readonly label = document.createElement("span");
  readonly cursor = new WordCursor(this.dom, this.label);
  readonly panel = new CutPanel(this);
  private readonly question = this.questionButton();
  words: Word[];
  private draft: ClipAttrs | null = null;
  private pageStarts: InsideStart[];
  private readonly lifetime = new AbortController();

  constructor(
    private node: PMNode,
    readonly editor: EditorView,
    private readonly getPos: () => number | undefined,
    decorations: readonly Decoration[],
  ) {
    this.pageStarts = startsIn(decorations);
    this.words = wordsNear(this.saved);
    this.build();
    this.listen();
    this.render();
  }

  // ---------- the clip ----------
  get saved() {
    return this.node.attrs as ClipAttrs;
  }
  get clip() {
    return this.draft ?? this.saved;
  }
  get pos() {
    return this.getPos()!;
  }

  showDraft(draft: ClipAttrs | null) {
    this.draft = draft;
    this.render();
  }

  /** Saves a change as its own undo step. */
  commit(clip: ClipAttrs) {
    if (!isValid(clip)) return;
    const { editor } = this;
    editor.dispatch(closeHistory(editor.state.tr.setNodeMarkup(this.pos, undefined, checked(clip))));
    editor.dispatch(closeHistory(editor.state.tr));
  }

  selectedWords() {
    return selectedWords(this.label).map((el) => this.words[Number(el.dataset.word)]);
  }

  /** Cuts the selected words, or deletes the clip with all of them. Without a selection it selects the clip, the next press deletes it. */
  cutSelection() {
    const chosen = this.selectedWords();
    if (!chosen.length) return this.select();
    const shorter = cutWords(this.saved, chosen, this.words);
    window.getSelection()?.removeAllRanges();
    if (!shorter) return deleteClip(this.editor, this.pos);
    this.commit(shorter);
    this.label.focus({ preventScroll: true });
  }

  /** As a whole, like a click on its border. */
  select() {
    window.getSelection()?.removeAllRanges();
    this.cursor.clear();
    selectClip(this.editor, this.pos);
  }

  // ---------- page ----------
  private build() {
    this.dom.className = "audioPill";
    this.dom.contentEditable = "false";
    this.label.className = "pillLabel";
    this.label.tabIndex = 0;
    this.label.setAttribute("aria-label", "Select audio words");
    this.dom.append(this.handle("start"), this.label, this.handle("end"), this.question, this.panel.element);
  }

  private questionButton() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "question";
    button.textContent = "?";
    button.setAttribute("aria-label", "This clip is right");
    button.addEventListener("click", () => this.commit(this.saved));
    return button;
  }

  private handle(side: "start" | "end") {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "edge";
    handle.dataset.edge = side;
    handle.setAttribute("aria-label", `Adjust audio ${side}`);
    this.panel.onEdge(handle, () => ({ side, cut: null }));
    return handle;
  }

  private render() {
    const { clip, words } = this;
    this.dom.dataset.block = clip.meta?.id || "";
    this.question.hidden = !clip.meta?.check;
    this.question.title = `${clip.meta?.check}. Click if the clip is right`;
    const speaker = clipSpeaker(clip, words);
    if (speaker) this.dom.style.setProperty("--spk", speakerColor(speaker));
    else this.dom.style.removeProperty("--spk");
    this.cursor.clear();
    renderLabel(this.label, clip, words, (cut) => this.panel.open({ side: "end", cut }));
    splitClip(this.dom, this.label, this.pageStarts);
    this.panel.refresh();
  }

  // ---------- mouse and keys ----------
  private listen() {
    const { signal } = this.lifetime;
    this.dom.addEventListener("keydown", (e) => insideKeys(this, e));
    // Clips move only with their own drag. The browser's would drop them as plain text.
    this.dom.addEventListener("dragstart", (e) => e.preventDefault());
    this.dom.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    this.label.addEventListener("click", (e) => this.onClick(e));
    document.addEventListener("pointerdown", (e) => this.onPointerDownAnywhere(e), { signal, capture: true });
    signal.addEventListener(
      "abort",
      onRecordingLoaded((path) => this.onLoaded(path)),
    );
  }

  private onLoaded(path: string) {
    if (path !== this.saved.source) return;
    this.words = wordsNear(this.saved);
    this.render();
  }

  private onPointerDownAnywhere(e: PointerEvent) {
    if ((e.target as HTMLElement).closest("#readPlay")) return;
    this.cursor.clear();
    if (!this.isOnControls(e.target as Element)) this.panel.closeUnlessDragging();
  }

  /** The panel and the buttons that open it. The clip's words count as elsewhere, like the rest of the script. */
  private isOnControls(target: Element) {
    return this.dom.contains(target) && !!target.closest("button, .cutPanel");
  }

  /** A click into the words places the cursor. */
  private onClick(e: MouseEvent) {
    if (!window.getSelection()?.isCollapsed || (e.target as HTMLElement).closest("button")) return;
    this.cursor.putNear(e.clientX, e.clientY);
  }

  /** Pressing selected words drags them out, pressing beside the text drags the clip, anything else selects. */
  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, .cutPanel")) return;
    const onWords = isOnWords(this.label, e.clientX, e.clientY);
    if (onWords) this.unselect();
    if (this.dragWords(e)) return;
    if (onWords) return selectBeyondClip(this);
    e.preventDefault();
    e.stopPropagation();
    dragClip(this.editor, { pos: this.pos, clip: this.saved, rest: null, whole: true }, e);
  }

  /** A click on the words ends what is selected in the script, or the next Backspace would delete that. To the browser, all
   *  words of a selected clip look selected, too. */
  private unselect() {
    const { state } = this.editor;
    if (state.selection.empty) return;
    this.editor.dispatch(state.tr.setSelection(TextSelection.create(state.doc, this.pos + 1)));
  }

  private dragWords(e: PointerEvent) {
    const elements = selectedWords(this.label);
    const chosen = this.selectedWords();
    // a selection that goes on outside the clip is the script's
    if (!chosen.length || bare(String(window.getSelection())) !== bare(chosen.map((w) => w.word).join(""))) return false;
    if (!elements.some((el) => isOnText(el, e.clientX, e.clientY))) return false;
    e.preventDefault();
    e.stopPropagation();
    const { taken, rest } = takeOut(this.saved, { start: chosen[0].start, end: chosen.at(-1)!.end }, this.words);
    const clip = { ...taken, meta: { ...taken.meta, id: crypto.randomUUID() } };
    dragClip(this.editor, { pos: this.pos, clip, rest, whole: false }, e);
    return true;
  }

  // ---------- called by the editor ----------
  stopEvent(e: Event) {
    return e.type === "pointerdown" || !!(e.target as HTMLElement).closest?.("button, canvas, .pillLabel");
  }

  ignoreMutation() {
    return true;
  }

  update(next: PMNode, decorations: readonly Decoration[]) {
    if (next.type !== this.node.type) return false;
    this.goOnPages(startsIn(decorations));
    if (next === this.node) return true; // only the look around it changed
    this.node = next;
    this.words = wordsNear(this.saved);
    if (!this.draft) this.render();
    return true;
  }

  private goOnPages(starts: InsideStart[]) {
    if (JSON.stringify(starts) === JSON.stringify(this.pageStarts)) return;
    this.pageStarts = starts;
    this.cursor.clear(); // it would stand where the word was
    splitClip(this.dom, this.label, starts);
  }

  destroy() {
    this.lifetime.abort();
    this.panel.close();
  }
}
