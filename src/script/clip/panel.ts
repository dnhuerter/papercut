// The cut panel under a clip: waveform, moving an edge by dragging while listening.
import { stopSound } from "../../audio/output";
import type { Word } from "../../audio/recordings";
import { Scrubber } from "../../audio/scrubber";
import { $, message } from "../../util";
import { type ClipAttrs, type Edge, edgeTime, hasCut, moveEdge } from "./model";
import { lengthOf, visibleRange, Waveform } from "./waveform";

/** What the panel needs from its clip. */
export interface ClipHost {
  readonly dom: HTMLElement;
  readonly words: Word[];
  readonly clip: ClipAttrs; // as it is shown, also in the middle of a drag
  showDraft(draft: ClipAttrs | null): void;
  commit(clip: ClipAttrs): void;
}

const HTML = `<span class="cutInside"><span class="cutBody">
<span class="cutWave">
<canvas width="800" height="100" aria-label="Audio waveform"></canvas>
<span class="innerEdges" hidden><button type="button" data-inner="end" aria-label="Start of removed audio"></button><button type="button" data-inner="start" aria-label="End of removed audio"></button></span>
</span>
<span class="cutStatus" role="status"></span>
</span></span>`;

const PIXELS_PER_SECOND = 100; // dragging a handle
const SCRUB_SECONDS = 0.24;
const UNFOLD = 220; // milliseconds
export class CutPanel {
  readonly element = document.createElement("span");
  private readonly canvas: HTMLCanvasElement;
  private readonly waveform: Waveform;
  private edge: Edge = { side: "start", cut: null };
  private dragging = false;

  constructor(private readonly host: ClipHost) {
    this.element.className = "cutPanel";
    this.element.innerHTML = HTML;
    this.canvas = $<HTMLCanvasElement>("canvas", this.element);
    this.waveform = new Waveform(this.canvas);
    this.canvas.addEventListener("pointerdown", (e) => this.drag(e, this.edge, true));
    for (const button of this.element.querySelectorAll<HTMLElement>("[data-inner]")) {
      const edge = () => ({ side: button.dataset.inner as Edge["side"], cut: this.edge.cut });
      button.addEventListener("pointerdown", (e) => this.drag(e, edge(), true));
      button.addEventListener("keydown", (e) => {
        if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        const { clip, words } = this.host;
        const t = edgeTime(clip, edge()) + (e.key === "ArrowLeft" ? -0.01 : 0.01);
        this.host.commit(moveEdge(clip, edge(), t, lengthOf(clip), words));
        this.refresh();
      });
    }
  }

  get isOpen() {
    return this.host.dom.classList.contains("open");
  }

  /** Makes a button move an edge: drag it to scrub, click it to open the panel. */
  onEdge(button: HTMLElement, edge: () => Edge) {
    button.addEventListener("pointerdown", (e) => this.drag(e, edge()));
    button.addEventListener("click", (e) => e.detail === 0 && this.open(edge())); // pressed with the keyboard
  }

  open(edge: Edge) {
    const wasOpen = this.isOpen;
    this.show(edge);
    if (!wasOpen) this.scrollIntoView();
  }

  close() {
    if (!this.isOpen) return;
    this.host.dom.classList.remove("open");
    this.edge = { side: "start", cut: null };
    stopSound();
  }

  /** A click elsewhere closes the panel, letting go of the mouse after a drag does not. */
  closeUnlessDragging() {
    if (!this.dragging) this.close();
  }

  /** Draws the clip as it is now. */
  refresh() {
    if (!this.isOpen) return;
    const { clip } = this.host;
    if (this.edge.cut !== null && !hasCut(clip, this.edge.cut)) return this.close(); // the cut was undone
    this.waveform.draw(clip, this.edge);
    this.waveform.load(clip, this.edge).then(
      () => this.isOpen && this.waveform.draw(this.host.clip, this.edge),
      (e) => this.status(message(e)),
    );
  }

  private show(edge: Edge) {
    this.edge = edge;
    this.host.dom.classList.add("open");
    $(".innerEdges", this.element).hidden = edge.cut === null;
    this.status("");
    this.refresh();
  }

  /** The panel unfolds below the words, maybe below the window. */
  private scrollIntoView() {
    setTimeout(() => this.isOpen && this.element.scrollIntoView({ block: "nearest", behavior: "smooth" }), UNFOLD);
  }

  private status(text: string) {
    $(".cutStatus", this.element).textContent = text;
  }

  // ---------- moving an edge ----------
  private drag(down: PointerEvent, edge: Edge, onWaveform = false) {
    if (down.button !== 0) return;
    down.preventDefault();
    const { host } = this;
    const wasOpen = this.isOpen;
    const original = host.clip;
    const origin = edgeTime(original, edge);
    const { from, to } = visibleRange(original, edge);
    const perSecond = onWaveform ? this.canvas.getBoundingClientRect().width / (to - from) : PIXELS_PER_SECOND;
    const toTime = (x: number) => origin + (x - down.clientX) / perSecond;
    this.waveform.fixed = onWaveform ? { from, to } : null;
    let draft: ClipAttrs | null = null;
    this.dragging = true;
    this.show(edge);
    const scrubber = new Scrubber(original.source, (e) => this.status(message(e)));
    scrub(scrubber, original, edge);

    const gesture = new AbortController();
    const target = down.currentTarget as HTMLElement;
    target.setPointerCapture(down.pointerId);
    const finish = (commit: boolean) => {
      gesture.abort();
      scrubber.stop();
      this.dragging = false;
      this.waveform.fixed = null;
      host.showDraft(null);
      if (commit && draft) host.commit(draft);
      if (!wasOpen && (draft || !commit)) this.close();
      else if (!wasOpen) this.scrollIntoView(); // only clicked: stays open
      this.refresh();
    };
    const move = (e: PointerEvent) => {
      if (!draft && e.clientX === down.clientX) return;
      draft = moveEdge(original, edge, toTime(e.clientX), lengthOf(original), host.words);
      host.showDraft(draft);
      scrub(scrubber, draft, edge);
    };
    const { signal } = gesture;
    target.addEventListener("pointermove", move, { signal });
    target.addEventListener("pointerup", () => finish(true), { signal });
    target.addEventListener("pointercancel", () => finish(false), { signal });
  }
}

/** Lets the kept side of the edge sound. */
function scrub(scrubber: Scrubber, clip: ClipAttrs, edge: Edge) {
  const time = edgeTime(clip, edge);
  if (edge.side === "start") scrubber.update(time, Math.min(clip.end, time + SCRUB_SECONDS));
  else scrubber.update(Math.max(clip.start, time - SCRUB_SECONDS), time);
}
